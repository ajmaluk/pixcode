# Gen UI input context separated from user body

Status: Implemented and validated. 2026-10-20.

## Targets and confirmed borders

User confirms: Gen UI status is an additional context and should be reused CLI The system reminder link; App Do not spell user anymore `text`, UI does not add decentralized filters. This round shall be carried out at that border.

Alteration level: commit-effect, persistence, recovery. Scope limited to existing `sendText` Carrying a Gen UI state, including regular dispatch, queue, immediate dispatch and guidance. New task start, goal, plugin context, verbs, web elements, etc. do not follow this extension.

There are two levels of problems before the restoration:

- `SessionPane` Read widget state, call before submitting command `buildGenUiModelContext` Put the tail in. `text`. The queue is already mixed and may be seen before the model request is executed.
- `composerPromptContexts` The complete resolution path is removed from the tail block, but not all the exits, such as queues, history and sharing, pass through it. Only new labels or UIs cannot resolve the data attribution of the body.

Liveshots and logs support "read state before sending, visible when queued"Log package does not have a complete target. Model side check and acceptance for current round E2E For retake requests, see the end check record.

## Target links and unique data source

```mermaid
sequenceDiagram
    participant W as Gen UI page
    participant H as Desktop Host widget state
    participant A as App submission entrance
    participant C as CLI input acceptance
    participant I as canonical input / existing persistence
    participant R as CLI reminder assembly
    participant U as user visible projection
    W->>H: save modelContent / privateContent
    A->>H: Read once according to this workspace / session
    H-->>A: widget state
    A->>C: text + independent genUiContext snapshot
    C->>I: The same inputId, the text and snapshot are saved in separate fields
    I-->>U: User text and original attachments
    I->>R: normal execution/queue promotion/boot/cold recovery
    R->>R: Reuse systemReminderAttachmentEntry
    Note over R: Only available for models, retaining untrusted data boundaries
```

The latest value for widget state is still managed by Disktop Host; The context of the model entered at a given time is managed by the canonical intent that entered. The executive end may be at a remote end. CLI Do not read desktop widget state file, nor re-examine the latest status when you are out.

Enter syntax:

1. Send access fixed workspace, session and command/input Identity, a snapshot taken prior to admission; The late return does not change the currently selected chat. The transfer retrys the same command load.
2. Quickshot only contains `{ path, state: modelContent }`♪ No pass ♪ `privateContent`. Follow 16 KiB Widget state, 100 records, 64 KiB context caps and order of determination; The new version of the empty distribution array is also maintained, making it clear that the body is not coded with the old tail block.
3. Queue the page from A to B and enter the remaining A in line; Subsequent new input for B. Directed to line up and immediately sent in line without re-collection.
4. Retry and history editor to follow the current snapshot of canonical inent; The queue is withdrawn and resubmitted as a new input and recollected. Do not add a second draft context, following the existing editorial/revocation syntax. The current round of user authorization is based on this programme.
5. Restarts the existing " Drops the outstanding queue " policy and does not resume the unexecuted input or its reminder. Can not open message
6. The page simply changes the status without triggering the model wheel. Cancel input not to be injected. The failure to read follows the current downgrade behaviour and allows the original text to send and record the existing alarm.

## Minimal changes

| Changes                                     | Location and duties                                                                                                                                                                                                        | No additional mechanisms                                                                     |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Separate text and snapshots                 | `packages/ui/src/v4/SessionPane.tsx`: Remove `text += context`, send separate fields; Retain current status collection time and action area                                                                                | Do not separate filters in the queue panel, message components                               |
| Define boundary data                        | `packages/shared/src/gen-ui/contract.ts`,`pixcode-protocol-v4/command.ts`,`input-intent.ts`: Add Options `genUiContext` schema/type Check JSON Number and size of bars                                                     | Shared only protocol and pure data binding without new display solver or reminder operations |
| Full Pass and Save                          | CLI `contracts/.../session.port.ts` It's from Bootstream. `commands/input-intent.ts`,`session-flow.ts`,`canonical-intent-replay.ts` Core. `input-intent-persistence.ts`: All visible map retention fields                  | Reuse existing input books and messages, do not add tables or side store                     |
| Unified model assembly                      | CLI `core/src/system-reminder/source.ts` Registration `gen_ui_state`; Regular dispatch, `steering.ts`,`session-history-hydrator.ts` Share a function to hang the snapshot to input entry, sort the projection and generate | Do not add context plugin frames, do not upgrade page data to a trusted system command       |
| Recovery and Projection                     | CLI `event-normalizer.ts`,`transcript-hydration.ts`,`product-projection.ts` Check canonical intent graphic mapping and reading of old records; Published user body from a standardized `text`                              | No individual changes to copy, navigation, search, share components                          |
| Get rid of the old coding responsibilities. | Gen UI Text Encoding Decoded with the old tail block to CLI; Delete App when source and old log access is complete `buildGenUiModelContext` # Call, UI right # `stripGenUiModelContext` Call and no call export            | Do not move other types of context solver                                                    |

This is a list of duties and does not imply that each listed document is subject to change. (a) To perform a reference check first and to remove the useless logic; The protocol field changes must be checked for App, Host Passes to CLI Three ends.

### Reminder reuse

Re-use existing source review, `systemReminderAttachmentEntry` and provider projection. The new source has a meta, provider-visible, preserve the semantic of history with the input of the parent. It's still inside. `<untrusted_gen_ui_state>`, with the explicit reference to the page status data; The outer layer is just an existing delivery mechanism.

Snapshot durability in canonical input, heat and cold recovery from the same flash to runtime entry: check and reminder text once while mounted `metadata.genUiState`. The assembly is requested to run multiple times each request (official request, token estimate, control) and only packaged without re-sequencing. There are no separate status entries in history, and the status and input are the same objects. Do not write a separate Gen UI synthetic message to avoid double, semi-subscription and duplicate recovery. Queue input to upgrade to follow the current service.

Ordinary users who enter and direct different assembly paths are currently used and must access the same mounted function. , and then input anentry to metadata (e.g. sub-agent input) `inputPresentation`) must be combined and cannot be replaced in whole, otherwise the state will be lost in the heat request. There is no need for all attachments to re-engineer both paths. It is normal behaviour for models to request re-testing and follow-up wheeling to carry history again; It is asserted that there is only one corresponding state for each input in the same history.

When requesting assembly, state does not participate in bubbles, MCS System merges these sort of steps. After all the sorting is completed, the derivative is next to the input to which it belongs `gen_ui_state` Reminder: input incorporated MCS System time MCS Pure text guide under), state is left on the side of user, before this system, as `[state][system]`(states can be incorporated into tool result); The rest of the input is `[enter][state]`. So the way you enter it moves, the state is adjacent to it: a boundary takes out multiple guides, the same border has a back-office notification, enters text attachments, turns loop after the guidance is removed, and adds attachments. The following shapes differ bytes of requests compared to the old version (state is a stand-alone entry after input, no bubble); The next request for the pre-upgrading session of this type will expire once:

- One border takes out multiple guides: MCS Turn Old As `[guide1][guide2][state1][state2]`, now `[guide1][state1][guide2][state2]`. MCS Two guides to a stym, all ahead of it. `[state1][state2][system]` Same as the old version.
- The following shapes only MCS It's different. MCS The bytes remain unchanged when opening. The old version leads to bubbles with the subsequent entries, over the non-frozen state:
  - And then there's a backstage announcement on the same border: old as `[guide][notify][state]`, now `[guide][state][notify]`.
  - Turn loop adds attachments after taking out guidance: old as `[guide][runtime_mode][todo][state]`, now `[guide][state][runtime_mode][todo]`.
  - Send immediately as after the prompt (prompt with attachments without text): old as `[prompt][guide][prompt state][guidestate]`, now `[prompt][prompt state][guide][guidestate]`.

The bytes of single prompt (with text attachments) and continuous prompt remain unchanged. The state is not sent when the input itself is not restored (e.g., when the cold is restored without text or annexes). The final contents go. `<system-reminder>` Packs and keeps untrusted data boundaries, not elevated to an independent system command. Enter consecutively in MCS The order is verified under both modes of the switch.

### History and Compatibility

- No more tag guesses on the normal body after the new entry has a separate field. The label of the same name written by the user in the new input should be kept in the body.
- Mixed text requirements in old App and old databases CLI . A single compatible decodator. Only recognize the full tail format, legal. JSON and legal entries; I'm not going to be able to use this video, but I'm not going to be able to use it. Do not just cut off the internal force column performance data and throw them out of their condition, and do not rewrite the historical database in bulk.
- The old format does not distinguish bytes between " system supplement " and " user-written identical legal tails ". Compatible decision `genUiContext` Fields are missing; New edition `sendText` Even if there's no state, it's passed. `[]`. The identical old hand-written tails are still indistinguishable and do not claim to be undiscovered. Invalid JSON, non-tail text and code examples all need to be returned.
- The sharing is a static snapshot and no longer goes through the machine. CLI. The minimum fix covers subsequent newly published/reissued sharing without retroactive modification of old snapshots on the server. History and Index Sharing CLI `mapMessageWithParts` from the snapshot; The old index is updated when the existing session returns to sync, and this time does not scan the offline history in bulk.
- App Host uses V4 hello `genUiContext` Capacity; Host → CLI Use Existing `runtimeCapabilities` query. The non-empty state requires two jumps of visible support, otherwise sending drafts is refused and kept without retreating to the text aggregating. Empty snapshots still allow the usual input of the old end.
- UI Delete the GenUI special filter. New input body, V4 event/history projection, old protocol snapshot shared CLI Regulating facts; The news of the new consumption is shared. The old static sharing that has been published remains the original snapshot.

## User visible export/impact rating

| scene / exit                                           | Current entry or data chain                                        | This check and attribution.                                                                                                                                              | Level          |
| ------------------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| Common Sender Normal, Gen UI follow-up                 | `SessionPane` → `sendText`                                         | App Collection; CLI Admission; This fixed target cannot be covered by a walkover.                                                                                        | must-inspect   |
| Queue preview, suspended full text, withdrawn editing  | `QueueItem` → `v4ConversationQueuePanel` / `v4QueueEditExtraction` | Canonical incent to save snapshots; All visible text is original; Withdraw original text and original annex                                                              | must-inspect   |
| Instant message, history, cold recovery, editing/retry | CLI Userline Projection and canonical intent replay                | Thermal and cold-like; Hide status does not generate additional user rows, rotations or edit targets                                                                     | must-inspect   |
| Copy body/dialogue, message navigator, session search  | User line and derivative display text                              | (a) Consumption of the same normative body; Do not expose state path, JSON or labels                                                                                     | should-inspect |
| Task summary/title, global search results              | Session summary, index and title input                             | (a) Manual title not affected; Automatic header input does not fit into the end block, and the final header does not contain internal tags; Old Index Check Rebuild Path | should-inspect |
| New sharing of publishing, anonymous sharing page      | CLI Session projection, hoo-hoo-hoo-hoo-hoo-hoo-hoo-hoo.           | The published data are clean in themselves and cannot be said to be merely hidden on the page; The old snapshots are at the compatible borders.                          | must-inspect   |
| Cell phones are in line, history and reconnection.     | `web-remote-replayable` Yeah, same. CLI Projection                 | Breakline Restore snapshot/delta (b) Not re-expose tail blocks; Do not add a new cell phone RPC allowlist                                                                | invariant-only |
| SSH / WSL / Docker Execution                           | Desktop Hostwidget state original input protocol CLI               | Status does not read from the executing local file; Workspace identity, session, path isolation                                                                          | must-inspect   |
| fork / rewind / compact                                | Copy, cut and valid historical boundaries of existing branches     | (a) To retain only the snapshot entered; Deleted or lost input cannot be stored in an additional state to revive                                                         | invariant-only |

The shared data is the same canonical input; The current status of the delivery of the interactive, desktop and mobile phones of the various exits. Annexes, models, model selections and other context are in the same input map that needs to be prevented from being lost when new fields are added.

Code evidence is derived from precise documents/calls for search; Codegraph is not available for this round and does not claim to have completed the call coverage of the chart index. The functional chart supplements the context entry, current code feed and attribution for Gen UI status.

## Examples and cutters

Main dimensions are Delivery (ordinary/queue/startNow/guide), life cycle (thermal/cool recovery/retest/several), isolation (workspace/session/path(e) Consumers (desktops/cell phones/sharing). Use of representative scenarios plus high-risk combinations without full multipliers.

| ID    | Settings and Actions                                                                                                                     | It must be asserted.                                                                                                                                                                                                     | Evidence / Status                                                                                     |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| GUC01 | Page is recognized by real Bridge model/private state; Send Normal Text                                                                  | canonical `text` (b) Equal to the original user language; (a) Status is only in stand-alone fields; Eventually, there's a copy of the document and there's no reference state; Only one user message for the interface   | Core/schema UT + Desktop E2E; accepted / planned                                                      |
| GUC02 | Controlled stream maintenance; Line up on Status A, change B and wait in the queue; Automatically and immediately.                       | Queuing phase without tails; Input A/B Freezing each; Send non-rereading immediately; Repeat command not repeated, failed re-injection                                                                                   | Bootstrap/Core UT + Desktop E2E; accepted / planned                                                   |
| GUC03 | (a) the controlled instrument boundary submission guide; Set a different figure to queue                                                 | (b) Keep matching snapshots for both pathways; It is only consumed at the established safe borders; Annex, modalities and original text unchanged                                                                        | Core/Bootstrap UT + Desktop E2E; accepted / planned                                                   |
| GUC04 | (a) The time when the input closes the running; Modify/delete real time widget state; Restart and continue.                              | ledger/message roundtrip keeps the original snapshot; The heat and cold history-related footage is consistent; The unexecuted queue continues to be abandoned in accordance with the old rules; No extra user lines      | Storage/Core UT + Desktop restart E2E; accepted / planned                                             |
| GUC05 | Retry, history editor, queuing back; fork/rewind/compact                                                                                 | retry/Edit to keep the original snapshot; (b) New submission for recollection after withdrawal; Branches only with reserved input; Compact does not restore the old state by side                                        | canonical replay/Core UT; The speed-line policy is fixed and the specific run-over is shown in matrix |
| GUC06 | Different path. workspace/session; Toggle chats during read status; Remote execution; I'll reconnect my cell phone.                      | (a) Not to target; Far CLI Do not read desktop paths; Clean queue/history sent from desktop on the phone snapshot/delta It's clean. Cell phones don't have any new collection capacity.                                  | service/Bootstrap UT + Desktop/mobile E2E; accepted / planned                                         |
| GUC07 | Queueed and finished messages to execute copying, editing, searching, navigation, title/caption, release sharing                         | DOM, bitle properties, clipboard, indexing and sharing data themselves are not systematically added tails; Original text and original attachment not lost                                                                | UI/Index UT+ Desktop/share E2E; accepted / planned                                                    |
| GUC08 | (a) Loading old tailings records; Enter empty/null/(b) Overstretching, illegal tailings and user text labels; Run! provider/MCS Variable | There's a boundary, Schema. JSON (a) Conversion, determination of order; The old format decodes without loss of model data; The body of the new format is not deleted by mistake; The same history without double status | CLI/schema UT; Fields' missing compatible criteria and double-jumping door is fixed                   |

Crop:

- `privateContent` Enter the model, autostart the change of status, retake it during execution, create another context queue: prened, in violation of existing isolation or input identity.
- Unanimous migration of start-up, goal and all other contexts: pruned, no expansion of the production portal.
- Gen UI Interactive: Pruned, no Sandbox; Only existing read/reconnect paths are measured.
- No full product across themes/languages: no layout change this time. Desktop/cell E2E Using the current representative configuration, the text and attribute assertion is duplicated and does not take into account the full subject/language coverage.
- The new version returns the old shared, batched database: pruned, the smallest option not involved. The old format retains the above-mentioned limitations with precision and the version is closed to double-jumping.

## Order of implementation and testing

1. Finalize this plan, identify two compatible borders and GUC05 A snapshot strategy; Synchronize Gen UI Layers CONTRACT, the root causes of the old jiggling. Write first, you can repeat it. GUC01/GUC02/GUC03 The failure test changes the logic of production.
2. Connect to protocol fields, canonical intent full chain and Core reminder first. Expand Existing `system-reminder-source`,`input-intent-persistence`,`runtime-reminders`,`queue-input-fidelity`,`v4-native-queue` and `v4-retry-reminder-persistence` Oriented packages, decoding codes and cold recovery claims.
3. App changed his independent participation. CLI The old read-compatibility is completed and the old production/stripping call is removed. Review of all visible maps without the need for each export filter to remedy the omissions.
4. New Desktop E2E Fire! `conversation-session/manual-review/pending/`, by the "Cool Recovery/ Cellular" grouping of the "Send and Visible Exports" "Queue/guide". Page fixture with Real `window.pixcode.setWidgetState`; Yes, I do. `gen-ui-e2e.mjs` It can only prove sandboxes/bridges, not complete App. CLI provider authentication.
5. Use it. case-local , processor fixure and `controlled-stream` Clear barrier, wait state or event before release, without sleep manufacturing time series. (a) Registration of principal requests and by-lines; Save DOM/Screenshots, commands and protocol input, final HTTP Request three layers of evidence. The test must not impersonate success by injecting UI store with "filtered" results.
6. Executing Root `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`;`pnpm test:engineering:affected --base <Implementation starting point> --dry-run` , and then run the actual selection range. CLI Run alone `pnpm --dir apps/pixcode-cli typecheck`,`lint` and affected Core/Bootstrap/Storage Package & Caller Test. Use finalized pending E2E Run the desktop and cell phone links.
7. Override matrix audit, fixture validation, diff self-check, and submit it to the warehouse rules after the necessary check. pending E2E Not automatically correct; Real. SSH Transfer, macOS/Windows/Linux Physical coverage and environmental obstruction are reported as evidence of actual execution.

## Validation records

First the failure test, then the production path. Directed regression cover field acceptance, queue/guide Metadata traffic, guide reminder, old tail decode, new format fonts, private isolation, MCS Order, SQLite cold recovery, retry/rewind Only one remains in status, old Host/CLI Rejects the state input and the history/index snapshot common decoding.

E2E Candidates: `packages/desktop/test/e2e/conversation-session/sharing/manual-review/pending/conversation-session-gen-ui-context.test.ts`. Real Page button saves state Queue in the running page changes Queue in Capture Model request restarts; Same example connects the actual Web phone viewer, checking the queue delta, refreshing the snapshot and completing history. The plugin replaces only the external model/relay and does not write UI session store.

CLI Targeted regression 235 passed. Desktop/cell E2E `desktop-e2e-20261020111709815-p82403-f4e763c93003e5b0` 1/1 Pass, no skip or retry; The five models/title requests are 200. The exit request contains only the entry snapshot, and the cold restoration retains each input and all requests are not privately owned. Desktop and cell phone queues. DOM/Properties and screenshots are only available in the user body.

The root impacts are measured to begin implementation. `ffb33ac0930f95591a5805e85659407768e52c4d` Select 1461 files, 1460 pass, 1 skip; 16414 passed, 6 jumped. Roots/CLI/E2E Type check, root/CLI lint, structural check, file change format check, fixture verification and review overlay matrix audits are all passed.

Can not get folder:%s:%s Real. SSH............................................................................... Windows/Linux The live machine was not used as evidence for this round. The original 4 functional charts do not retain the suspension margin and do not extend the present restoration.
