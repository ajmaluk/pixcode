# Feishu group collaboration

The new implementation of thread input materials follows [Thread Input Materials Refactor](bots-topic-input-materials.md); the body-spliced references and automatic `bot_topic_context` injection in the historical record below will be replaced by standard references and text attachments.

The architecture registration reuses two existing boundaries: `conversation-quote-context` generates only model-visible references and trusted source notes; `window-topic-resource-relay` binds the physical connection to the logical session and delegates validation, reading, and cancellation to the existing resource relay channel. The registration does not change the behavior of canonical input, the Bot delivery owner, or the default disabled channel send entry.

## Identity and activation

One enabled group has one default conversation, plus independent topic conversations. The default key remains `(botId, chatId)` for backwards compatibility; topics use `(botId, chatId, threadId)`. Each conversation has one current task. `sender.open_id` is the actor, never the conversation identity. Card callbacks use `context.open_chat_id`. Different groups and private chats have independent task, workspace, model, pending interaction and history state. Shared workspace files are not isolated: activation discloses that concurrent groups can edit the same files. No automatic worktree is created.

Only the privately bound owner can `/enable` a group. Initial activation copies the private workspace/model/thought level into a new draft, but not its task, conversation or automatic permission grants. Missing workspace rejects activation. Repeated activation is idempotent. `/disable` stops intake, callbacks and delivery, without cancelling accepted work. Re-enable preserves context, not missed output. Removal from the group, unbinding or owner replacement revokes group access; joining again requires explicit owner activation. Both ordinary Feishu/Lark groups and dedicated topic groups are supported. Other providers are excluded.

### Model Selection After Cold Restore

The model of a bound task is persisted by the Agent Session and is not restored from a Bot draft or the task index. During cold restore, a temporarily unavailable Provider may leave the runtime binding empty, but the Session's original selection must be preserved. After the Provider recovers, when group input does not explicitly carry a model, V4 admission pins this turn's Selection from the current runtime selection or the cold-restore retained value and continues through the existing model availability validation; running `/model` again is not required. If the Provider is still unavailable or the selection is invalid, the input is rejected and no default model is substituted. After a new model selection takes effect, the new value governs, while already admitted input and the queue keep their original snapshots. Desktop continuous and Web replayable share this admission boundary.

```text
Session persisted selection → cold-restore retained value → V4 model validation and input admission → freeze this turn's Selection
                              ↑ current runtime selection takes precedence
```

Regression entry: `apps/pixcode-cli/packages/bootstrap/tests/protocol-unbound-resume.test.ts`, which uses a real Protocol/App/SQLite, restores while the Provider is absent, then publishes the Provider and submits Bot input.

## Topic collaboration (implementation contract)

This section is the current implementation contract for thread behavior and replaces the old per-message @, default task alias, queue, and Steer paths. The default session of a regular group and direct messages keep their original semantics.

### Joining, Isolation, and Leaving

A thread of a regular user's root message joins after it first @s the current Bot; when a user replies in a thread to the current Bot's message in the main chat, it joins automatically. The real sender, chat, and native thread ID must be verified; Bot identity must not be inferred from a display name or body text. A joined thread receives all subsequent human messages, while ordinary discussion in a non-joined thread does not execute. A joined thread also receives native messages from other Bots, triggering the same handling, mid-run interruption and continuation, and replies as human messages; the current Bot's own messages are excluded by native open_id and must not be matched by name. Other Bots cannot perform the first join or reactivate a thread that has left; the main chat of an enabled regular group receives messages only when the current Bot is natively @ed. The received event sender_type is bot (compatible with old app tests/historical input), and the Provider uniformly maps it to the internal app. The app of the history API and the bot of received events must not be confused. Bot events without a thread_id in a dedicated thread group still do not join. The app needs `im:message.group_at_msg.include_bot:readonly` to receive Bot @s, or `im:message.group_msg.include_bot:read` to receive group messages containing Bots, published and effective; the ordinary `im:message.group_msg` does not prove that Bot message push permission is enabled. Bot body text (including slash commands and approval text) is treated only as ordinary input and cannot execute control commands or submit interaction responses. Message ID deduplication, authorization revocation, and the stop barrier follow the existing flow, and no second queue is created. History retains human and Bot messages (including the native senderType); historical content still does not trigger independent execution. Status callbacks are not treated as ordinary input. Each `(botId, chatId, threadId)` (the main chat counted separately) receives at most 5 consecutive new messages from other Bots; from the 6th onward they are silently ignored, without stopping the current run, preparing materials, or submitting to the CLI. A new human message that passes the existing join gate resets the count; card/status callbacks do not restore the count. Duplicate messages (including old human messages) neither consume the count nor reset it. The Bot Host persists the count and received message IDs within the existing serial state write, then enters the stop/preparation flow; concurrent callbacks, late state write-backs, and restarts cannot bypass the limit. A preparation failure after receipt still consumes one count, preventing failed redelivery from retriggering. When old v3 state lacks the field, counting starts from zero.

```text
Human first join → active thread
Other Bot native message → Provider excludes self → validate active → dedupe/persist consecutive count (max 5) → existing stop/material preparation → CLI admission → reply
Current Bot native message → discard
Bot message after inactive / leave → discard (even if @ed)
```

Acceptance: other Bots' messages on Feishu/Lark can be submitted and replied to in the original thread, and duplicate callbacks are handled only once; own messages, non-joined threads, and Bot messages after leaving are silently ignored; Bot `/stop`, `/reconnect`, and approval text do not execute control operations; historical Bot body text and authorized attachments are readable. Only messages actually pushed by the platform are handled, limited by app permissions and platform event scope; synthetic-event tests do not prove push capability for a real tenant.

Each `(botId, chatId, threadId)` binds an independent task, including threads formed by Bot replies. On first join, the boundary is frozen, history is read, and required materials are prepared; the task is created and submitted only after success. The group configuration snapshot is inherited, but other tasks' context or approvals are not; the same workspace still shares files, and no worktree is created automatically. Concurrent messages during joining must not be lost or create duplicate tasks. An unknown thread identity is rejected and does not fall back to the main chat.

`/stop` stops the current round and cancels unsubmitted input while keeping the join; a bound user's `/leave` stops and leaves. @ing again restores the original task and backfills history. `/history off` pauses the thread; missing history permission blocks joining and provides the app permission link and publishing instructions. Group disabling/unbinding/leaving the group revokes join, card, and delivery authorization.

### Stop and Continue

```text
inactive --first trigger--> preparing initial materials --success--> active/idle
active/idle --message preparation complete--> running(runId)
running --new human or other Bot message--> stopping(runId) + preparing pending messages
stopping --stop confirmed AND all materials ready--> running(nextRunId)
active --/leave--> inactive (task retained)
```

On receiving a new message, a stop is requested immediately, and material preparation may proceed in parallel. The stop request binds the old run using the existing protocol expectedForegroundExecutionId (from activeWorks); a log traceId must not be treated as execution identity. The next round is submitted only after the authoritative terminal state. During stopping, all messages are merged in join order while the original messages are each retained; the same run is stopped only once. Natural completion racing with stopping advances only once; late notifications do not affect the new round. Side effects of completed tools are not rolled back, and forced preemption of tools cannot be promised.

Batching stores each message's messageId, senderId, senderName, body, references, and flat attachment index in the existing botGroupSource.messages; the last message serves as the receive boundary, and message IDs must not repeat. The UI displays these structured originals one by one and does not parse spliced body text.

The preparation cache stores only unaccepted input; the CLI CommandInbox remains the only acceptance queue. The Bot layer must not build an accepted queue. Submission uses a stable commandId; if confirmation is lost, the original command is queried instead of executing again. Before cold restore/attachment upload, the Host records a cancellation generation isolated by task and remoteSessionId, and validates it again after the upload completes; /stop and /leave increment the generation, preventing old input from being received late. This generation does not store accepted input.

Cancellation and command sending share a task/workspace/remoteSessionId-level serial barrier. When sending acquires the barrier, it rechecks the preparation generation; cancellation immediately invalidates old generations not yet sent and returns only after waiting for commands already sending and their ACK reconciliation to close out. A command already sending is linearized before the cancellation and cannot be promised to be withdrawn; a later stop reads the authoritative runtime state after close-out. The barrier manages only in-flight Host calls; it does not store accepted input and does not replace the CLI CommandInbox.

```text
Prepare (generation N) → recheck N inside the serial barrier → send/ACK reconciliation → release barrier
Cancel → generation N+1 (reject unsent N) → wait for in-flight sends to close out → cancellation complete → authoritative stop
```

Regression must cover: cancellation not completing early while a no-attachment send is internally suspended, old generations waiting on the barrier being rejected, barrier release after a send failure, new-generation input, CLI idempotent pass-through of the same commandId, and remote session identity isolation. Control commands/approvals/Q&A go through dedicated channels; they do not trigger ordinary-message interruption and are not blocked by material preparation. Results not yet delivered after the old round is interrupted must not be sent as final results; content already sent is retained.

### Input Materials and Display

On first display, show the root reference (real original text, sender, time) and an openable thread-history text attachment. This message's body stays as is; an @ alone creates no placeholder body or empty bubble. Subsequent messages display sender, body, and attachments independently; even when executed in the same batch they are not merged into one UI bubble. root_id does not represent an explicit reference; a reference is appended only when the user explicitly references another message. The root reference is not repeated and bot_topic_context is not injected.

History is read on first join, and ongoing messages are collected through events; gaps after reconnect are backfilled incrementally. Each time, at most 200 messages are read automatically with the root message retained separately, deduplicated by message ID, with coverage and gaps recorded. The history text includes time, sender name and ID, message ID, body, and attachment name/type/reference. Required attachments of the current message and explicitly referenced ones are prepared through the existing upload flow and submitted once; other historical resources are looked up within the task's authorization scope. It does not depend on the user installing lark-cli; historical commands and approval text cannot serve as control input.

Preparation/waiting-for-stop uses OneSecond, execution uses OnIt, completion of the corresponding round uses CheckMark, and failure uses CrossMark. Interruption/cancellation removes unfinished reactions; each input is independently associated with a run, and later completion cannot retroactively mark an old message. The UI uses lightweight preparing/waiting-for-stop/retry states; an interrupted answer is retained and marked "interrupted by a new message". The queue card, BotGroupTaskNotice, and duplicated source body are not restored.

### Protocol Boundary for Interruption Attribution

The App does not infer automatic interruption from message order. When the CLI's activeWorks owns input attribution, it carries an optional sourceCommandId, which together with foregroundExecutionId identifies this run; when input attribution is missing, the ordinary stop display is kept. When the Bot initiates a stop for a new message, it records the interrupted input by this authoritative mapping; manual /stop and /leave do not write an automatic interruption reason. The UI reads the reason through the same task's Bot state subscription; no independent runtime or accepted queue is added, and mobile keeps its original replayable boundary.

```text
CLI activeWorks(executionId, sourceCommandId)
  → Bot new-message stop specifies executionId
  → automatic interruption reason of the original input
  → App stop label for the corresponding sourceCommandId
```

### Preparation State Display Boundary

The Bot service temporarily stores unsubmitted messages and preparation state; getBotStates projects only messageId, sender, body, and preparing/waitingStop/failed state, without attachment binaries or credentials. The App projects preparing messages into the conversation flow; after failure the temporary row is removed, with no error block or retry shown. After the CLI accepts a message, the temporary display is removed immediately and the formal message is shown by the CLI row; cancellation, leaving, authorization revocation, and closing clear the temporary state. This cache is not persisted, does not rerun automatically, and is not an accepted queue; after a service restart, materials are rebuilt under the existing history boundary.

### Message Bubble for Input in Preparation

Each human input in preparation belongs to the conversation flow. The source row shows "Feishu/Lark · sender" and a non-shrinking loading icon; when the icon is hovered or keyboard-focused, the tooltip shows "Preparing materials" or "Waiting for the current execution to stop". Preparation text is not persistently shown inside or below the bubble. The body still reuses the full formal message component with collapse/expand; an empty body shows only the source and state icon and creates no empty bubble. After material preparation fails, that temporary display row is removed, with no red error block, retry button, or orphaned source label; the server-side failure record, execution, and Feishu-side reply are unchanged. Long names are truncated without squeezing out the state icon. The provider comes from the currently bound Bot's configuration or the received source; Lark is not guessed to be Feishu.

```text
Bot unaccepted material (messageId) → timeline render unit → formal body component + source-row loading icon
CLI formal message (botGroupSource.messageId / messages[].messageId) → formal bubble
                           └→ preparing bubble with the same ID no longer shown
```

Preparing messages join ConversationTurnGroup and participate in the existing message-flow height measurement/scrolling; no extra hint is hung at the bottom of the Timeline. The running live tail is preserved; a round in execution must not be moved into the historical virtual list for the preparing state. Display is derived only from the current timeline and Bot state; no cache or accepted queue is added, and messages are still published by their respective owners. After a formal message with the same original ID arrives, the late preparing state is hidden; deduplication must not match by body text. Reusing the same bubble component does not mean retaining the same DOM node across owners. Desktop continuous and mobile replayable keep their original paths. Acceptance covers multiple inputs, blank bodies, preparing/waiting/failure, retry, the overlap window where the formal message arrives first, and Chinese/English, light/dark themes, and desktop/mobile widths; component browser evidence does not replace real Feishu and mobile remote-control end-to-end.

### Implementation and Acceptance Record for This Change

- Late material cancellation on service dispose, Bot removal from the group, and bound-user changes already has group-service regression tests; full cross-end validation still awaits manual acceptance.
- The App has integrated lightweight preparing/waiting-for-stop/failure-retry states and distinguishes automatic interruption from manual stop; component and service tests pass, while real Desktop/mobile display still awaits manual verification.
- Retry must match the current taskId and workspaceIdentity; the waiting-for-stop phase covers messages authorized later, and old callbacks after cancellation cannot update the new generation's state.
- The first root reference and its attachments are deduplicated uniformly at submission, with the original message attachment indexes recomputed; subsequent messages' own attachments are retained. Regression tests cover root resources prepared in advance.
- Old thread queue/Steer discard events update only the original input state and send no queue notice; thread interruption no longer sends a duplicate stop notification.
- A dedicated thread root validates thread_id and the same-group root message through the native message API; an old alias is read only during idle migration, and after success it is deleted and an independent binding is saved. Existing service/Provider tests cover these paths.
- Agent event replay tests verify that the original sender, references, and attachment indexes are retained after passing the snapshot schema; real persistence restart and mobile replayable display still await manual acceptance.
- Automation: 81 group-service tests and 177 Agent projection tests; the stop coordinator, runtime stop barrier, preparation state, original-message display, and interruption label have dedicated tests. Root, Agent bootstrap, and E2E type checks pass.
- Pre-push check: `NODE_OPTIONS=--max-old-space-size=8192 pnpm verify:pre-push` passes (Lint: 43 existing warnings, 0 errors). The script enumerates only committed diffs, so the staged content of this change was checked separately: 15 modified test files pass; the full related set for 24 modified source files used `vitest related --run --pool=forks --maxWorkers=2`, with 893 test files and 9,916 tests passing and 4 skipped.
- Environment record: the threads test pool on Node 24.14.0 repeatedly hit SIGSEGV in the V8 memory reclamation thread (visible in macOS native reports), and raising the heap limit still left occasional occurrences; it was finally switched to independent process isolation, and the same related test scope passed in full without disabling check rules.
- Dev was not started and UI E2E was not run. Real Feishu/Lark, Desktop/mobile, cross-system, and real restart recovery all await manual acceptance by the user following the materials document steps; automated tests do not replace these results.

### Migration and Validation Boundaries

Old independent tasks are retained; topicAliases pointing to the default task are used only for one-time migration: at a safe idle boundary an independent task is created, the independent binding is saved, and the old alias is deleted as the migration completion record. The original task is retained and its full old context is not copied. The resident alias route is removed, and two thread execution implementations are not maintained.

Desktop continuous, mobile replayable, owner/lease, workspaceIdentity, and remoteSessionId keep their existing boundaries. Automated validation covers stop races, concurrent joining, message deduplication, material failure, authorization revocation, and migration; real Feishu/Lark, Desktop, and mobile display are manually accepted by the user, and dev is not started for this change. Unfinished real validation must be listed explicitly in the delivery.

### Historical attachment retrieval (local/stdio/WebSocket integration under verification, 2026-09-08)

Remote forwarding uses a private reverse channel on the existing Desktop-to-server stdio connection. Only the credential-owning Desktop Host authorizes/downloads the resource. The source connection must validate the current logical workspace and remoteSessionId before invoking Bot authorization. The model cannot choose a Host, URL, credentials or transfer destination. Desktop and mobile stream profiles remain unchanged.

Resource transfer uses begin/chunk/finish/cancel, at most 384 KiB per decoded chunk and the existing 20 MiB attachment limit. At most two live downloads per connection are retained for 120 seconds; overflow rejects immediately without queuing. Every chunk and finish rechecks the original authorization. Cancellation, timeout and connection close abort downloads and erase retained bytes. The receiver checks the declared byte count and SHA-256 before passing the file to its existing CLI uploader. This short-lived resource transfer state is not an accepted input or execution queue.

For a shared WebSocket Server, register a private resource peer only on the existing capability-authenticated `/ws/host` connection. Bind workspaceIdentity + remoteSessionId from trusted V4 facade calls, never message bodies. Two live peers cannot claim the same route; closing a peer removes its routes. A normal `/ws` mobile/browser connection cannot register a resource peer. Each reverse request resolves exactly one peer and the Desktop then revalidates its own current logical session and Bot authorization. There is no last-client fallback, broadcast probing, reconnect or new runtime.

```text
Remote CLI -> remote Host -> same stdio reverse channel -> Desktop Host
                                                        authorize + download
Remote CLI <- existing attachment uploader <- bounded chunks + final authorization
```

Native verification found that a file reply in the dedicated topic UI offered forward, recall and selection actions, but no quote-reply action in the inspected client. The archive retains a file placeholder; the `ReadTopicResource` tool now requests the original resource through a trusted input and authorization generation. Local, SSH/WSL/Docker stdio and standalone WebSocket Server integration are under verification; controlled transport tests do not establish native end-to-end acceptance.

The Host `readTopicResource` service now resolves a trusted input ID to its accepted task/topic archive and validates the supplied authorization generation, group history opt-in and workspace identity. It rechecks authorization around native I/O and returns one size-checked transport-ready attachment. Provider metadata lookup supports file, image and rich-text image messages; cancellation reaches the native download. This service is the download boundary. The local Agent reverse request uses existing chunked upload into its own CLI, validates the bytes and writes a session binary artifact. A final authorization check runs after upload before returning the reference. Stdio callbacks use the bounded private reverse channel described above. Native local/remote file materialization and original-topic delivery remain pending verification.

The retrieval capability must bind to the executing task, not model-supplied bot/chat identity. A model may select a message/resource reference already present in that task's admitted topic background; it cannot request arbitrary group history. Host validates the current task/workspace identity, parent and topic authorization generation, and the original native message's chat/thread before downloading. Recheck authorization after network I/O before exposing bytes. Disabled/rebound/unrelated topics fail closed.

```text
current task tool -> typed Agent/Host request (archived message reference)
                  -> Host task + workspace + group/topic authorization
                  -> native message/resource verification and download
                  -> existing chunked target-runtime attachment transport
                  -> bounded tool result / target-local resource reference
```

Reuse dependency-injected Agent ports and reverse protocol requests; keep provider credentials in Host. Maintain cancellation, resource lifetime and atomic failure semantics. Remote requests carry workspaceIdentity and remoteSessionId and return target-accessible resources, never Desktop absolute paths. This lookup is read-only task work, not a new input queue, approval response or change to execution policy.

Required regression: an archived same-topic file can be read on demand; an unarchived, cross-task/chat/thread reference, revoked authorization, failed download or interrupted transfer returns an explicit failure without exposing partial data. Native acceptance must ask for a value found only inside the file, verify runtime content and original-topic delivery, and separately record remote workspace coverage.

Group enable/disable is group-wide. Within a topic, new/clear instruct the owner to open another topic; task displays its bound task without cross-topic switching. Stop, configuration and interaction controls affect only the bound conversation, subject to existing role/busy restrictions. Group reauthorization rotates the version for all topic contexts; pending deliveries are invalidated, not replayed. Every send/card action checks group authorization plus topic/task/run/request identity. An unavailable source message may fall back only to the same thread; never to main chat or another task.

UI reuses task list/conversation/queue/approval surfaces. Title defaults to group plus topic title. The reply action bar does not expose topic details or a topic context dialog. Summary corrections are ordinary task input. Only failed or unknown deliveries expose recovery controls in reply actions; do not restore BotGroupTaskNotice or composer result panels. Desktop continuous and mobile replayable boundaries, owner/lease and workspace identity remain unchanged.

Acceptance includes two ordinary topics, dedicated topic groups, bot-result follow-up, plain-message silence, incremental overlap/ACK races, long-context/gap/summary conflict, cross-topic card attacks, disable/restart/remote disconnect, attachments and delivery. Run protocol/service tests, Desktop E2E/mobile regression and real pnpm dev:desktop CUA against Feishu; record Lark/cross-platform limitations separately. Automated fixtures are not evidence of real tenant permissions or native topic behavior.

Service-level card acceptance explicitly verifies sibling-topic attacks: a queue card from topic A used in B, another chat, with another task or an old authorization version must return a toast-only rejection before calling CLI cancellation. An unrelated member cannot cancel A's input even with its otherwise valid card. The original author may cancel the matching A input; B's input remains accepted. Re-enabling the parent group must not make either topic's earlier cards valid again. These controlled tests establish service authority only, not native callback delivery or multi-device timing.

## Inputs and commands

Only user messages mentioning the current bot are admitted. Strip only that bot's mention; preserve other mentions. Deduplicate by provider message ID, not text or event ID. Text and rich-text images are supported. A reply mentioning the bot can attach the explicitly referenced image/file from the same chat (and same topic when applicable). Topic history follows the opt-in contract above. Attachment preparation is all-or-nothing and uses existing size/type rules.

Everyone can submit prompts and use help/status. Only the initiating actor or the owner can answer ordinary questions or cancel that actor's queued request. Only the owner can enable/disable, new/clear, stop, workspace/project, model, mode, think, reconnect, task, or approve/deny permissions and plans. Existing command policy also applies. Bind remains private-only; reply granularity is fixed to summary in groups. Help is role-aware; cancel only cancels a menu. Ordinary text never implicitly answers a group interaction. Desktop/mobile questions belong to the owner. The first valid answer wins; stale or unauthorized callbacks do not mutate cards. Owner authorization is checked in the service, not in card markup.

`/new` creates a draft; the next prompt creates the task. Old tasks retain history but lose active delivery. Task history/selection is restricted to this group. Running, pending interaction or queued input blocks task/workspace switching. Stop retains the canonical Desktop queue semantics. Queue cancellation operates on the CLI item; racing execution cannot stop the whole task. Message edits/recalls do not automatically cancel, edit or roll back accepted input.

## One input queue and delivery

```text
group mention -> verify/deduplicate/prepare attachments --+
desktop/mobile input -----------------------------------+-> owner route
                                                          -> CLI CommandInbox
                                                               |       |
                                                     UI projection   group result
```

Group input requests FIFO delivery, never automatic steering. Order is CLI admission order, not client timestamps or attachment download start. Acknowledge only after admission; queued replies offer cancellation. Stable command IDs allow ACK recovery without duplicate execution. Interactions and cancellation bypass ordinary input queueing. Text and attachment references survive queue operations, promotion and transcript persistence. No second accepted-input queue in the Host, Bot service, renderer or relay.

Groups receive final per-input summaries, necessary questions/approvals and terminal failure/stopped/discarded status, never streaming/tool progress. Replies reference the original message when possible. Do not prepend the sender name or open_id to reply bodies, including stopped/failed/discarded notifications. Desktop/mobile source labels remain for inputs from those devices. A recalled source falls back only to the same authorized group. Desktop/mobile inputs also deliver to the currently attached group. Private replies keep streaming cards.

Group message reactions reflect canonical input lifecycle instead of permanent OK. Only after CLI admission may a queued input show waiting; direct execution shows working. Run start replaces waiting with working, completion shows success, and failure shows error. Cancellation/stop removes the bot's status reaction and keeps the existing textual explanation. Late admission acknowledgements cannot overwrite running or terminal state. Repeated events must not stack reactions. Only this application's reactions may be replaced; member reactions are untouched. Provider failures are presentation failures and never resubmit or reject an accepted input. Native emoji mapping: waiting `OneSecond`, working `OnIt`, success `CheckMark`, error `CrossMark`, cancelled/stopped no reaction. On mutation, list the message's reactions to reconcile this application's status after restart; never delete member/other-app reactions. This does not resume discarded work. Queue acknowledgement uses one compact row with localized waiting text and a cancel button, preserving the existing authorization and command payload. The same queue card follows the input lifecycle: waiting (cancel enabled), working, done, failed, stopped, cancelled or discarded (all without cancel controls). Persist the card message ID and input state per canonical input. A card whose creation completes after run start/completion must immediately catch up to the latest state; late admission and repeated events cannot revert the card. Serialize card mutations per input and recheck group authorization/current task before each update. Card failures never replay execution. Existing cards without a saved message ID are not discoverable by scanning group history.

Persist task/group association and result delivery records, including stable send IDs and payload, to support Host recovery and result-only retry. Revalidate bot, group and active task before every send/retry. Disable/task-switch invalidates old pending delivery. Unknown send outcomes require reconciliation; retries must not rerun the task. Respect rate limits and split oversized results. Scheduled output also rechecks group authorization. No replay of output suppressed during disable.

## UI, authority and recovery

Reuse existing desktop/mobile task, transcript, queue and approval components. Show group/source/sender in the task and transcript. The composer does not show a persistent group-sync or shared-workspace banner (2026-09-07 product update). Only unresolved delivery failures/unknown outcomes show the recovery panel; it disappears when all results are resolved. Delivery failure has result-only retry. Status uses workspace display names, never internal absolute paths or credentials.

Default group execution requires approval, without inherited private auto-grants; only owner-controlled configuration/approval changes policy. Source metadata is trusted attachment data, never authority derived from prompts. New protocol data has strict runtime schemas and remains backward compatible for private inputs. Persist group state separately from private bot state, serialize shared-file writes.

Keep desktop-continuous, web-remote-replayable and bot subscriptions separate. Preserve owner/lease/stale-run routing, workspaceIdentity and remoteSessionId. Disconnected remotes only reconnect via explicit reconnect; do not run locally. UI rebuilds use existing queue recovery; CLI restart retains the existing explicit discarded semantics. Runtime logs omit secrets/content; high-frequency logs are debug.

## Acceptance

Tests cover owner activation/revocation; two groups and private isolation; exact mentions; duplicate delivery; attachments and cross-chat rejection; one mixed-source queue; cancel/start races; actor/owner interaction rules; stale multi-client cards; approval isolation; draft/new/history switching; stop/disable/removal; per-input summary and Desktop delivery; rate limits/unknown outcomes/result-only retry; Host/CLI restart and remote boundaries; mobile, themes and locales. Implement tests before code. Run typecheck, lint, focused unit/integration and Desktop E2E. Real Feishu and cross-platform results must be reported separately from fixture tests.

### Feishu API Permission Check (2026-09-07)

Receiving group @ events uses `im:message.group_at_msg:readonly`. Reading an explicitly referenced message and its attachments additionally requires the app identity's `im:message:readonly` or `im:message`; this is a different permission from `im:message.group_msg`, which subscribes to all group message events. Configuring only the @ event permission does not guarantee attachment downloads succeed. The Bot must still be in the group the original message belongs to and pass the server-side same-group validation; when permission is insufficient, the message is invisible, or an attachment cannot be downloaded, the whole input fails and the remaining text is not executed.

Sources: [Get specified message content](https://open.feishu.cn/document/server-docs/im-v1/message/get) (updated 2026-04-10), [Get resource files in a message](https://open.feishu.cn/document/server-docs/im-v1/message/get-2) (updated 2026-08-27). The all-group history query API was not used.

### Delivery reconciliation

An uncertain send is never retried automatically. Desktop/mobile expose delivery recovery beside the timestamp in the corresponding completed reply action bar. No recovery panel is mounted above the composer or queue, and saved result bodies and sender IDs are not repeated. A compact localized icon opens a popover with retry or reconciliation actions; successful and in-flight sends render nothing. Persist an optional sourceCommandId from the trusted task event inputId on each delivery segment. Match it against canonical user-input rows in the product turn; runtime turnId is not the product turn ID. Records without a source command are not guessed onto another reply. The service projects in-flight delivery as pending while preserving crash-safe unknown persistence; after the operation settles it broadcasts the final state. The operator can mark it received, or confirm that it was not received; the latter changes it to a definite failure and exposes the existing resend action. This reconciliation does not execute a task or read group history. Both reconciliation and resend recheck the current group authorization and task association. Concurrent delivery still in flight cannot be reconciled. State changes use the same serialized persistence path as group lifecycle changes.

Input origin labels use an optional `inputOrigin` (`desktop` / `mobile`) injected by the trusted Host command attachment, never inferred from prompt text or a client-supplied client ID. It travels with the canonical input through queue, retry and transcript restoration; bot sender metadata takes precedence in group replies. This display field does not change continuous/replayable delivery modes.

Each historical group task also retains its workspace path and optional identity. After changing the current workspace, `/task` can still list that group's earlier local/connected workspace tasks, and Desktop can label an earlier task as paused. The history map is not an access grant for unrelated tasks or a request to connect a disconnected remote workspace. Older records fall back to the current workspace.

The per-message input association persists its admission outcome. A repeated provider event for an accepted input never issues a new admission, including after Host/CLI restart. An unresolved admission is reconciled through the existing stable command query while the original request is active; later redelivery does not guess that an unknown command was never executed. It reports that the operator must check the task, rather than submitting that message again after dedupe expiry.

Remote group controls use the already validated attachment scope:

```text
Bot group input / queue control
  -> existing remote MessagePort attachment
  -> Host injects workspaceIdentity + remoteSessionId
  -> task adapter validates the loaded task's workspace identity
  -> existing Agent owner route / CLI CommandInbox
```

The three group queue service methods carry optional remote target fields for compatibility. A target from another workspace is rejected before uploading any attachment or reading/changing its queue. Local calls retain their existing target.

Saved deliveries retain the group authorization generation that created them. Disable/re-enable, bot removal and rebinding cannot make an in-flight retry valid again merely because the same task remains current. Every retry checks both the saved invalidation status and that generation immediately before sending.

Group task creation requests `permissionScope: session` on the V4 create command. Only this path persists the task immediately and initializes an empty build-mode session ruleset before acknowledging creation; normal Desktop drafts stay deferred. Group draft configuration is applied afterwards, so an owner's explicit mode choice is retained and cannot update the shared project ruleset. The first-input guard remains for older group tasks, but does not reset an already isolated session.

## Group member display names

Group attribution resolves names from the current chat's member directory using `GET /im/v1/chats/{chat_id}/members?member_id_type=open_id`, with the application permission `im:chat.members:read`. Private chat contact lookup remains unchanged. The provider follows pagination, coalesces concurrent requests, and caches names per provider, bot, application, credential reference and chat for one minute. Failures receive a short retry backoff; partial directories are never published.

A read-only service authorizes directory access against the enabled bot and group, including a second authorization check after network I/O. The UI shares one lookup across historical messages and queued inputs without rewriting saved source IDs. Current names take precedence over saved names. Missing names use only the last six ID characters, without a generic member label; hover and click/tap expose the full ID. Names never participate in authorization. Directory failure must not reject otherwise valid input or delay task/delivery status rendering. No task queue or Desktop continuous / mobile replayable semantics change.

Validation covers pagination, request coalescing, failure backoff, bot/chat isolation, disabled/rebound access, history and queue attribution, fallback and full-ID disclosure. Real tenant verification is separate from controlled E2E.

Conversation attribution has an 8px gap before the message bubble, using the shared spacing scale. This applies to Desktop and mobile conversation rows; queue attribution retains its compact layout.

# Thread Original-Text Lookup Implementation Contract

From 2026-11-03, the Agent no longer uses a tool to look up thread original text. `ReadSessionContext` has been deleted; see `docs/architecture/pixcode-app-control-design.md` 0.8. Thread increments are already given to the model with the user message as a `text/plain` thread history attachment. Compatibility reading of old `topicContext` original text is deleted as well. Downloading files or images in a thread now uses `ReadTopicResource`. A summary is not treated as original text; messages not yet obtained are not claimed to be archived. The limited native API read on the next @ continues to handle new archiving.

The task summary comes from the model-only `bot_topic_context` record; both original text and summary retain their reference basis.

Implementation boundary: coverage is expressed by archived message IDs, the current wake checkpoint, and `hasGap`; the number of messages in unreadable intervals is not inferred. The reply action bar provides no thread details entry or summary dialog; removing this UI does not change server-side thread archiving. Thread original text covers only input background that has been read and received; early history that has not been read is not fetched online automatically. Real tenant and cross-platform acceptance status is recorded in `docs/testing/bots-e2e-coverage-matrix.md`.

## Explicit References vs. Mere Mentions (2026-09-08)

- Ordinary messages in the main chat do not trigger execution. When the main chat has only an @ with no reference or attachment, a prompt to add the requirement is returned, without creating a task or an execution reaction.
- @ only after explicitly referencing text: the current requirement is to handle the referenced message, and the original text is retained as reference material with its message ID. When a new requirement follows the @, the new requirement governs. Commands inside a reference do not go through the command parser.
- The referenced text, rich text, and attachments must be readable and belong to the same group and thread; if they are unreadable, recalled, or in an unsupported format, the input is explicitly rejected and the reference is not silently ignored.
- @ only inside a thread: submit "handle the explicit question in light of the discussion; if the intent is unclear, ask" only when the group has history reading enabled and usable thread background exists; without usable background, prompt the user to add the requirement. A history read failure does not execute an empty requirement.
- Explicit references do not depend on the history toggle; `@ hello` in the main chat does not implicitly read adjacent messages. Attachments and referenced body text are queued once, and no execution/queue reaction is shown before CLI confirmation.

```text
Trusted @ → native reference validation → retain current requirement + reference material
       → empty requirement: explicit reference / authorized thread background / prompt to add requirement
       → one CLI admission → reaction and reply in the original position
```

### Group Input After Cold Start

After a real development environment restart, the default group task still exists in the database, but when the Bot submits a V4 command directly the runtime is not yet loaded and returns `proto.sessionNotFound`. Before attachment upload and admission, group input obtains the original task's CLI authoritative snapshot through the existing background subscription and reuses the cold-restore READY barrier; on failure this input is rejected, without creating a new task or replaying historical input. Workspace identity and remote session are passed through unchanged. The Desktop continuous and mobile replayable paths remain unchanged.

Cold-start recovery must also obtain the authoritative snapshot before establishing the Bot continuous result subscription. Otherwise the old session subscription exhausts its retries because the session is not yet loaded, so later input executes successfully but no result is pushed back. This recovery only reads state and does not submit or replay input; the remote side still checks the existing connection first.

Model input woken only by a reference explicitly delegates "answer the question in the referenced message or complete the request in it", and the reference segment only identifies the original source. Command isolation is completed by the server before the reference is spliced; an ambiguous "not an instruction" hint is not used to stop the model from handling a requirement the user explicitly referenced.

## Access Token Validity Period

Verification with an @-only message in a real group found that the event was received normally but notice delivery returned `99991663`. The Provider previously cached each obtained token for a fixed 90 minutes, ignoring the remaining validity seconds returned by the API's `expire`; obtaining an existing token does not mean regaining a full validity period. The cache must use the request start time plus the returned `expire`, keeping the refresh 60 seconds early. A missing or invalid validity period is not cached and no validity period is guessed; a valid token from this call may still be used for this request. This fix does not replay the failed requirement and does not change the queue or the Desktop continuous / mobile replayable paths.

```text
Read cache → remaining validity over 60 seconds → use
         → no → obtain token → save validity by expire → this call
```

### Bot Attachment Admission Connection Identity Fix (2026-09-08)

A native rich-text message triggered `fault.attachment.connectionUntrusted`: the Bot task adapter called the bare Agent attachment API directly without injecting a trusted connection identity through the existing V4 connection scope. The fix reuses an independent connection scope for Bot access by workspace identity and remoteSessionId; the Bot snapshot, attachments, admission, command reconciliation, and cancellation for the same target share the connection. It adds no runtime or queue and does not modify the respective attachments of Desktop continuous / mobile replayable. Workspace identity and remoteSessionId continue to pass through.

```text
Bot task adapter → Bot trusted connection scope → existing Agent client → CLI CommandInbox
                    └ attachment begin/chunk/commit use the same connection
Desktop / mobile → existing own connection scopes ────────────────────┘
```

### 2026-09-08 Thread Interaction Card Delivery Regression

In a real CEDAR thread, an approval card appeared in the group main chat. Temporary approval/Q&A cards must use the same thread anchor resolution as ordinary replies: replyToMessageId first, then rootMessageId; when there is a threadId but no anchor, sending fails and must not fall back to the group main chat. Card creation must pass reply_in_thread, and later updates keep the same card. Both creation and update of interaction cards retain the group, thread, task, and authorization version in groupCard; the temporary-card path cannot bypass the identity constraints of ordinary group cards, and normalizing the permission mode to streaming_card must not drop these fields.

### Standalone Server reverse resource regression

Both HTTP Server entrypoints require transport tests on real loopback WebSockets: only capability-authenticated /ws/host attaches a resource peer; ordinary /ws does not. Two simultaneous Desktop connections with different remoteSessionId values must receive only their own reverse validation requests. Closing one connection removes its route without removing the other. These tests use synthetic resource readers, not a live tenant.

## App Bound Group Chats (Phase 1)

In Bot settings, a flat group list is shown below the workspace access scope of the current Feishu/Lark Bot. The visuals reuse the Bot settings SettingsGroupCard, with title and rows uniformly px-4/py-3 and borders, background, and corner radius consistent with adjacent settings. Each group has one row only: group name (long names truncated with title retained), recorded thread count, and a group-level toggle; no tasks, thread details, expand arrows, or detail entries are shown. The thread count is the number of distinct threadIds recorded under the current bound user, including threads that have left; it does not represent the actual total number of threads in the whole Feishu group. Only group default records for the current botId and current ownerId are shown, aggregated by chatId, and direct messages are not counted.

```text
group list hook -> getBotStates -> group default records + deduplicated thread counts
group toggle -> setGroupEnabled -> existing group authorization owner -> bots:group-state -> re-read
```

The UI does not optimistically modify authorization state; the toggle is disabled while saving, and a failure shows a retryable error. After switching Bots or closing the page, late reads do not update the new page. On receiving a group-state broadcast it refreshes, and re-enabling does not resend history. Disabling a group retains its tasks and follows /disable's semantics for input, card, and push-back invalidation. When the Bot master toggle is off, group configuration is retained but group toggles are disabled with the reason explained; a group toggle never auto-enables the Bot. When there are no bound groups, guide the user to @ the Bot in a group and send /enable. A load failure must not be shown as an empty group list. Existing services/RPC are reused, and the desktop continuous and mobile replayable task paths are unchanged.

Manual acceptance: Chinese/English, light/dark themes, single-row truncation on narrow screens; two Bots/two groups do not cross; 0/multiple thread counts; state syncs when switching and reopening the page; disabling/re-enabling does not delete tasks or resend; failure recovery is retryable. For this phase, per the user's request, dev is not started; the real UI and mobile remote control are verified manually by the user.

## Group Reply References and Sender Reminders (2026-09-23)

Direct replies inside a group (task results, commands, requirement prompts, error notices, approval and Q&A cards) use Feishu native references and @ the current asker by real user ID at the start of the card. When a user references someone else and then asks, both the reference and the @ point to the current asker, not to the author of the referenced material. Inside a thread, the sender is @ed only when the triggering message explicitly @s the Bot; ordinary thread messages are only referenced, not @ed. The group main session and direct messages keep their original behavior.

Each round reads the existing inputs.source by trusted inputId; the most recent speaker, group owner, or previous round's source must not be used to guess the target. A thread batch references source.messageId (the last message of the batch), and the first body reply @s, in input order, the deduplicated senders of this batch who explicitly @ed the Bot; participants not explicitly mentioned are not reminded. Every segment of a long answer references the same message, with @ only in the first segment; an independent interaction card reminds separately, and PATCHing the original card adds no reminder message. The @ is for display only and does not change the original approval/Q&A permissions.

```text
Group message → existing input source (message/sender/batch list) → CLI accepts input
      → result with inputId → Bot determines reply target → existing delivery persistence
      → same group/thread authorization check → Feishu native reply + card at
```

Input and queue remain managed by the existing owner; delivery stores only the generated result's reference, mentionedUserIds, segments, and stable delivery ID. Retries recover from that record and do not re-resolve the sender from current group state. Desktop/remote tasks continue to use bot-channel-continuous, and the mobile replayable boundary is unchanged. Client or scheduled-task results without trusted group input generate no personal reference or @; thread position still uses the original thread anchor. Old deliveries without mentionedUserIds keep their original behavior, without guessing or backfilling historical reminders.

An invalid original message degrades only after an explicit rejection: an ordinary group drops the reference and keeps the @ in the original group; a thread first tries a different valid root anchor once, and if the root anchor is also rejected it fails, without degrading to the group main chat or retrying in a loop. Uncertain results such as timeouts remain unknown and are not resent automatically; retries allowed after rate limiting or restart keep the original reply target; disabling/rebinding continues to invalidate delivery through the original authorization version. Commands and temporary cards follow the same reference degradation rules.

Acceptance: single user, multiple interleaved users, referencing others, thread batches, long-answer segments, commands, and independent interaction cards are all associated correctly; no-source and direct-message cases add no reminders; recall/root-anchor invalidation/rate limiting/timeout/restart do not cross people, loop, or deliver duplicates. Unit tests assert routing, cards, and persistence; reference jumps, @ display, and notifications in the real Feishu client need independent real testing and cannot be inferred from mock passes.

### Thread Model Inheritance Boundary (2026-09-23 fix)

A new thread reads a structured model snapshot from the group's current task via getTaskModelSelection, retaining providerId, modelId, and options.reasoningLevel; it must not be reverse-derived from the model configuration menu or the task.model display value. For example, the display value GLM-5.3-Flash$max should inherit model GLM-5.3-Flash and the independent max thinking level. While the group is still a draft, its explicit draftOptions are inherited; after the thread is created it keeps its own snapshot and does not change automatically with the group's later model selections. Existing wrong drafts need explicit repair; this change introduces no runtime compatibility for a wrong modelId.

## Admin To-Do Reminders (2026-09-23)

When a group chat or thread needs admin handling, a real @ is generated with the bound bot.providerUserId as the sole recipient: an admin-only operation is rejected, permission approval, plan approval, group not enabled, history off, model selection unresolvable, workspace unavailable or out of bounds, remote disconnect/reconnect failure. Ordinary Q&A, task results, and general tool errors are not escalated to admin to-dos. Insufficient Feishu app permission gives only app-admin configuration guidance and does not infer that the bound user has app management permission.

An admin reminder replaces the ordinary sender reminder and retains the native reference and original thread position. An unauthorized card click still only toasts; when admin assistance is first needed, a separate notice is sent, without updating the shared approval card or granting the clicker permission.

```text
Service identifies admin to-do → current bound identity + group/thread + reason/approval request
                   → in-process notification dedupe → original send/interaction-card path
New input successfully received / corresponding block recovered → clear blocked-reminder record → later blocking again can remind again
```

Deduplication is only a bounded in-memory notification record and adds no task/input queue; after a service restart or capacity eviction of the record, reminding again is allowed. While the same block persists, later notices keep their text but no longer @; different threads, admins, or approval requests are independent. Approval card PATCHes generate no new reminders, and ordinary follow-up questions do not consume admin reminder records. Acceptance covers the positive and negative scenarios above, repeated operations by multiple people, thread isolation, reminding again after recovery, and button rejection not modifying the original card.

## Native Mention Nodes and Channel Replies (2026-09-23)

Current entry as of 2026-10-21: ReplyToChannel's default registration, Host default send wiring, and model invocation prompt are disabled by comments only, while permissions, protocol, send implementation, and test materials are fully retained; the future plugin is not yet implemented. The proactive channel replies and name-based mentions below are no longer exposed by the default Agent. Native input nodes, assignment recognition, UI display, and automatic return of ordinary final replies are retained; model assignment material no longer carries a send refId, and the original prompt source is retained as comments.

```text
Bot input → persisted source → model assignment context → final reply → Bot automatic return
ReplyToChannel default registration / Host send wiring / model invocation prompt: disabled by comments
ReplyToChannel handler / permissions / protocol / Bot send implementation: fully retained
```

This change adds no avoidance rules. Trusted Feishu mentions are saved in original order in BotGroupInputSource.contentParts, batch by batch; appId together with the existing botId/chatId/threadId/messageId delimits the app and session. text remains a compatibility projection and must equal the node concatenation result; the client renders only from trusted nodes and does not recover identity from @name text. Ordinary text, names, and reference material do not by themselves constitute a send address; a name must be resolved through the Host query below before sending. Unknown target types allow native mentions, and @everyone does not enter personal nodes.

Input → Provider nodes → existing inputs.source / canonical intent → queue / transcript / desktop continuous / mobile replayable execution → ReplyToChannel(refId, text parts) → CLI execution input identifier → authenticated Host reverse request → Bot task binding check → existing delivery → Feishu receipt

ReplyToChannel is used only for extra native replies explicitly requested by the user; it cannot specify an arbitrary group, Bot, or bare ID. The service uniquely resolves the currently bound group chat/thread by workspace and task and validates the authorization version and appId; the current input is not required to carry botGroupSource. Reference nodes may come from native messages already received by that task under the same valid binding, supporting "mention them again" from desktop and mobile continuations. Results distinguish sent/failed/unknown/invalidated, and only sent confirms delivery; a stable toolCallId corresponds to one delivery record. Node-based body text generates native ats in order; @name or Markdown in ordinary model output cannot be parsed into send commands. System initiator/admin reminders are deduplicated against body mentions, and body mentions do not change approval permissions. Old messages without nodes keep their text and no ID is guessed; nodes from other tasks, group chats, threads, old authorizations, or rebound apps cannot become send targets.

The tool takes the execution inputId from the assistant.parentID of the persisted toolCall, and channel binding and target resolution are owned exclusively by the Bot Host; later queued input cannot replace the send target currently executing. Before sending, it also checks that the input has not been stopped/cancelled and the app has not been rebound. Body text is limited to 1–2000 characters in a single delivery; a retry of the same toolCall returns the persisted receipt, and uncertain results are not resent automatically. Cancellation before the Host request is sent blocks submission; after the request is sent, a delivered message cannot be withdrawn, and caller cancellation/disconnection cannot be treated as not sent. The trace is retained through the reverse request, remote relay, and delivery record.

Formal client messages, preparing state, and the queue share channel chips (@name + Feishu/Lark); old messages without nodes keep their original display. After copying or recalling into an ordinary text editor, no channel send authorization is carried, and a sendable identity is not reconstructed from strings. When display text and node projection disagree, it falls back to ordinary body text, avoiding stale target associations still being shown after editing.

ReplyToChannel is exempt from tool approval by default: in build, edit, and plan modes, replying to an existing authorized session needs no further permission prompt; it is still marked as a real network side effect and is not disguised as a read-only tool. Explicit project deny/ask rules keep priority. The exemption applies only to this built-in tool and its channel.reply contract; other network send tools keep their original rules. Before sending, the Host still validates task binding, session, app, and refId; a missing, ambiguous, or invalid binding fails directly with an explainable error.

Acceptance: after a successful Feishu native @, appending "mention them again" from the client/mobile still sends to the same group/thread; no binding, multiple bindings, rebinding, disabling, references from other tasks/threads, and cancelled input cannot send. CLI → authenticated reverse request → Bot state sole owner resolves binding and historical nodes → existing delivery idempotent delivery. No cache or accepted queue is added; the input and recovery paths of desktop continuous and mobile replayable remain unchanged.

### Mention by Name (2026-10-08)

When the user explicitly asks to "@someone/some Bot" without a native node, ReplyToChannel accepts `{type: "mentionName", name, candidateRef?}`. @ text in ordinary final output does not automatically trigger sending. The Host forms candidates from the group member directory of the current task's valid binding (full pagination, reusing the 60-second cache) and trusted mention nodes already received by that task under the same authorization; names are normalized by Unicode NFKC, trimming, and case folding, then matched by containment. A unique candidate sends directly; with multiple candidates, a unique exact full-name match takes precedence, otherwise selection is requested. Platform IDs given by the model are neither parsed nor accepted. Internal spaces in English names are retained; explicit list separators such as enumeration commas, commas, and newlines form multiple mentionNames, and names are not split on spaces alone. All names must be queried; clarification results list all unresolved items, do not skip later names because the first failed, and do not describe unqueried or unsent names as successful. The group member API does not include Bots; a Bot never natively mentioned and without a trusted identity requires the user to native-@ it once. A directory query failure must not assume "no other person with the same name" and send.

```text
User explicit request → CLI ReplyToChannel(name) → Host validates task binding → query group members + trusted nodes
  → unique candidate: resolve real ID → revalidate binding/input/credentials → existing delivery → receipt
  → multiple candidates: needs_clarification + bounded candidates (name, type, distinguishing label, opaque ref), zero sends
  → no candidate/query failure: needs_clarification + reason, zero sends, ask user to native-@
User selection → new toolCall, name + candidateRef → re-query and verify candidate → send
```

The model is not allowed to choose a same-name candidate itself. Candidates are bound only to the current app, credentials, group, and authorization and cannot be reused across groups/authorizations; the selection identifier contains no bare ID, and no pending-confirmation queue is added. If any one of multiple targets is unresolved, the whole message is not sent. At most 10 candidates are shown; beyond that, a native @ is required. An ordinary candidate list generates no @ notification. The request fingerprint and resolved nodes of the same toolCall are saved with the existing delivery; rereading the receipt does not re-resolve recipients from a new directory and does not resend; changing the name or body under the same toolCall is rejected. Old delivery records remain compatible. Asynchronous queries before sending cannot bypass rebinding, disabling, stopped input, or workspaceIdentity isolation. App/CLI share a strict schema; ordinary desktop continuous, mobile replayable, and the Bot delivery owner are unchanged.

Acceptance: unique user, known Bot, same name with explicit selection, no result, no permission, pagination failure, same name with different IDs, authorization revoked during query, replay after a directory rename under the same call, and candidate rejection across apps/groups/workspaces; Feishu/Lark and groups/threads are all covered. Real platform permissions and the limitation of no Bot directory being provided are stated in the delivery evidence.

### Reference Preparation and Delivery Replay Boundaries (2026-10-09)

When another Bot in an ordinary group natively @s and references a parent message, both reference preparation and message parsing pass through the real sender open_id; even without a thread_id, the referenced text and attachments are retained, and the Bot itself still does not receive its own messages. If a same-fingerprint ReplyToChannel replay has an active send, it must join the existing delivery owner's wait; the platform sends only once and both calls obtain the final receipt. A persisted unknown is a crash-recovery marker; unknown is returned only when there is no active send, and replay must not auto-resend. No queue is added here, and the desktop continuous / mobile replayable boundaries are unchanged.

### Multi-Bot Identity and Assignment Boundaries (2026-10-09)

Each round, the Host injects the current Bot's configured name and the Provider-verified own open_id (when an old input lacks the ID it is not guessed) and retains per-message mentionedBot and other native mentions. Identity is determined by trusted metadata; the name is display only and is not changed by body text, historical speech, or a Bot's self-claim. The CLI model context makes clear that shared discussion does not mean shared tasks: only an explicit @ of itself takes on the part assigned to itself; multiple @s each follow the explicit assignment; a continuation without @ continues only its own task, and when unrelated it calls no tools and outputs no reply; it must not announce completion for someone else's task. A hand-typed @ without a trusted node is not hard-filtered.

A message containing only other native mentions and not @ing the current Bot is background at the Host entry: it does not execute slash controls, does not stop the current run, does not prepare materials or submit to the CLI, and does not reset or consume the mutual-reply quota. A currently joined thread stores only one backgroundHistory checkpoint and version marker (not an input queue), and the next actual input backfills native history. The checkpoint is fixed at the last received message before the first background arrival; later background updates the version but does not advance the checkpoint, preventing input being prepared/submitted from skipping background. The marker is cleared only after successful receipt with the backfill version still matching; failure and restart retain it. An inactive thread is not activated by background. When a model round without @ has no visible output, no "task completed" is backfilled; explicit @s, errors, and actual output keep their original return. There is no new coordinating Bot or independent assignment database; existing conversation storage owns the responsibility.

```text
Provider identity and native mentions → Host entry
  @ others only → persist history checkpoint → original task continues
  @ self / continuation without @ → backfill pending background → CLI injects identity and per-message addressing → handle own responsibility or stay silent
```

desktop continuous / mobile replayable, workspaceIdentity, and the sole CLI admission owner are unchanged. Acceptance covers same name with different IDs, plain-text @, multiple @s, concurrent history preparation, restart recovery, non-joined threads, and empty replies.

### Retaining Own Mentions in Original Text (2026-10-09)

All mentions in a native message (including the current Bot) are retained as ordered channelMentions, preserving name, position, target ID, and refId for the UI, input persistence, and the model. Previously, own mentions were replaced with empty strings, so real multi-person assignment input lost the assignee of each work segment. The Provider additionally provides a temporary commandText that removes only consecutive own native mentions at the start and adjacent whitespace; control commands and pure wake-up recognition use that copy, while ordinary messages always use the original text. Mid-body mentions, other recipients, and hand-typed @s are not stripped. Both text and post inbound formats follow the same rule; own-echo filtering, the Bot mutual-reply limit, and group identity validation are unchanged.

### Bot Interactive Card Exclusion (2026-10-09)

Only Bot cards carrying operation controls such as buttons, selectors, input boxes, and forms are excluded as automatic-reply input. interactive is merely the Feishu card carrier; pure markdown/text conversation cards still participate in discussion normally. A Bot confirmation message referencing an operation card is likewise filtered; a reply referencing an ordinary conversation card is not filtered. This does not depend on Chinese/English confirmation copy. The Provider uses native mentions and the ordered at nodes in the card to recover trusted mentions; when the sender-side body ID differs from the receiver-side ID, the platform-provided ordered mentions are used, and the raw body ID must not be treated as this end's identity. If a card event contains only client-upgrade placeholder content, the real card is read through the native message API of the same group and thread; a read failure does not submit to the CLI. History filters operation cards and Bot confirmation replies referencing them within the batch through the optional controlCard classification, while ordinary conversation cards are retained and scan boundaries and checkpoints are unchanged. A human actively referencing a card and human clicks still follow the existing authorization flow. Own echo, the consecutive-five limit, desktop continuous, and mobile replayable are unchanged.

### Group Chat Stop Silence (2026-10-09)

After a task is successfully stopped in the group main chat or a thread (including cancellation and interruption), no stop notification or status card is sent. Stop execution, input state, reactions, and task-list updates still complete normally; stop failures and no-active-task cases retain their error notices. Private conversation behavior is unchanged, and CLI admission, desktop continuous, and mobile replayable paths are unchanged.

### Cross-Task Name Lookup (2026-10-09)

Name candidates reuse native mentions from received historical input under the same Bot, same app, same provider, same chat/thread, and same authorization in the current group binding; candidates are not deleted by taskId or end state. An old task identity participates only in mentionName resolution, and an old refId cannot be used for direct sending; the current task's send authorization, revocation, concurrency recheck, and directory-failure policy are unchanged. Other groups or other authorizations are not read, and IDs in the local Bot configuration are not treated as this end's native IDs.

### Review Regression Boundaries (2026-10-09)

History pagination first uses native metadata to determine the call boundary/checkpoint and excludes deleted messages, then expands cards inside the window. A card read failure outside the window must not block input; a read failure for necessary material inside the window still forbids submission. During stopping, batch validity is judged per message by commandText/body, references, and attachments; the tail message's command copy does not represent the whole batch, and merged body text is not reparsed as a control command. The model's trusted mention projection computes isCurrentBot from the native target ID, so the specific position of a same-name recipient can be associated with its own identity without exposing other recipients' IDs.

```text
History metadata → boundary filtering → necessary card expansion → CLI admission
Per-message input → stop barrier → whole-batch validity judgment → submit retaining original messages
Native mention targetId + current bot openId → isCurrentBot → model assignment
```

Current authorization, the Host persistence owner, sole CLI admission, and desktop continuous/mobile replayable are unchanged.

Model identity positioning supplement: in addition to the mention list, per-message input projects ordered text/channelMention nodes so a native @ can be distinguished from a hand-typed text with the same appearance; each mention contains only ref, name, channel, and isCurrentBot. Batches are grouped by messageId, and repeated mentions retain each occurrence position; the canonical original text and persistence structure are unchanged.
