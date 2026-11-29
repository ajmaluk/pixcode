# Bots E2E Case Catalog

## Topic collaboration additions

- BOT-E2E-TP-01 (also covers mention-only guidance without admission and quoted text in one CLI queue input): a native-topic-bound task uses the real Host/CLI queue; Desktop
  source and attachments survive cancellation; resolving its saved delivery through
  the reply action bar targets that topic and works at narrow viewport widths.
- BOT-E2E-TP-02: two ordinary topics and a dedicated topic-group root create distinct
  tasks; ordinary discussion is silent; the next mention sees only the incremental
  background up to its own message. Requires real Feishu CUA evidence in addition to
  provider/service tests. No fixture can prove tenant permissions or native routing.

This document records the end-to-end behavior contract for Bot channels. Bot cases are independent of conversation-session: they reuse the PixCode task stream, but their entry points, state owners, and external evidence live in `BotsService` and provider APIs.

## Scope decisions

| Boundary                | Decision                                            | Rationale                                                                                                    |
| ----------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| This round's main scope | The complete Feishu/Lark `streaming_card` lifecycle | This is the user-visible behavior in the branch with the highest cross-layer risk                            |
| Provider environment    | CI uses a mock Feishu HTTP API                      | Avoids instability from real tenants, credentials, and networks                                              |
| Task timing             | `controlled-stream`                                 | Running-state expansion and terminal collapse must be observed; `fast-text` cannot prove intermediate states |
| Client semantics        | `bot-channel-continuous`                            | Bot streams do not enter mobile `web-remote-replayable` recovery semantics                                   |
| Multi-host runtime lock | A later independent process E2E                     | Service integration regression already exists; multi-process fixtures do not run mixed with card semantics   |
| Plan approval UI        | Excluded                                            | It has no direct state intersection with the Bot channel lifecycle                                           |

## Accepted cases

### BOT-E2E-AT-01: File and rich-text attachment submission

- Setup: Feishu/Lark private chat and an enabled group chat; the platform resource interface returns a 6 MiB standalone file and 3/6 MiB rich-text files, using an isolated attachment cache and task service stand-in.
- Action: Native `file` messages and `post` messages containing body text and a top-level `files` array enter the Bot through the provider callback, download attachments, and submit this round's input.
- Assert: Attachments are completely cached with bytes matching the platform response; the private-chat prompt contains the cache path and the group-chat submission carries complete file attachments; no size-limit prompt is returned; a download failure still returns an actionable error without submitting a task.
- Evidence: Platform HTTP requests, real cache files, and task submission parameters; this does not represent real tenant, model, mobile UI, or remote transport verification.
- Status: accepted, manual-review pending; `bots/delivery/bot-large-attachment.test.ts`. The 2026-11-06 macOS WDIO isolated replay passed 12/12, with run evidence in the coverage matrix; not promoted and no new CI admission added.

### BOT-E2E-MODEL-IMMEDIATE: Continuing directly on Feishu after desktop model selection

- Level supplementary verification: an existing session keeps Provider/Model unchanged and switches only the level through the slider or shortcut, without sending from desktop;
  Session Selection must first confirm the target level, after which a real Feishu input's request uses that level.
  Running and already-queued inputs keep using the original level; an unbound draft does not create a session early.
- 2026-11-03 macOS fixed development-build real test: the same GLM-5.3 Coding Plan was adjusted from Max to High,
  no desktop message was sent, and the conversation continued directly on Feishu; the real request's `output_config.effort` changed from `max` to `high`,
  with both rounds returning OK. Session update events matched message snapshots; queue and running usage E2E passed 2/2.

- Setup: Feishu is bound to an existing Session with model Start; desktop opens the same session.
- Action: Desktop selects the account provider Provider, without clicking a model or sending a desktop message, and sends directly on Feishu.
- Assert: After the success receipt, the actual Feishu request uses the account provider; existing running rounds and admitted queues keep the original model.
- Assert: A configuration failure does not show as switched; same-named models are still distinguished by Provider identity; a new draft does not change other sessions.
- Status: accepted; the 2026-11-03 macOS real Feishu continuation passed. At 15:58:44 configuration confirmed the account provider, at 15:59:26 the actual network request was `account-provider-standard-api / GLM-5.3`, and it completed at 15:59:32. Between the switch and the Feishu send there was no second model click or desktop send.
- Regression: both `conversation-session-model-switch-queue.test.ts` cases passed (running auto drain and held-queue send-now), and CLI frozen Submission and old-read-basis regressions passed. Real mobile devices and Windows/Linux native clients were not actually tested.

2026-10-21: ReplyToChannel's default registration and send wiring are commented out and disabled, and the MN-02/FN-01 combined E2E is temporarily skipped,
with the original cases and fixtures fully retained for restoration after plugin integration. Tests in MN-01/MN-03 calling the Bot service directly
continue protecting the original implementation. The default tool-send records below are only historical evidence and do not mean the current entry is available.

### BOT-E2E-MN-03: Name mentions without a native ID

- Setup: An authorized group/topic with a group-member directory and historical trusted bot mentions; the input contains only a text name.
- Action: ReplyToChannel queries by name containment; a unique candidate or unique complete match sends directly, and multiple people resolve separately.
- Assert: English names retain spaces; all unresolved names return at once, and an unqueried name cannot be described as successful.
- Assert: A unique target becomes a native at; duplicate names/no results/no permission mean zero sends; the same toolCall delivers only once.
- Evidence: MN-01 service/platform E2E covers both channels and groups/topics; MN-02's real CLI continuation looks up group members by name.
- Status: formal; `bots/channels/feishu-channel-mention.test.ts`, confirmed promoted by the user on 2026-10-08. Real tenant permissions and mobile UI await verification, and platform stand-ins are not treated as production proof.

### BOT-E2E-SR87: Draft effective selection and first dispatch

- Setup: A bound Bot has saved a personal-plan model/high; the target selection service returns a Team effective selection with the same model/high.
- Action: View `/model` and `/think`, then send the first ordinary message; separately attempt a level change and dispatch with an invalidated result.
- Assert: The menu shows the effective identity and level without changing the draft; the first task adopts the effective selection; an invalidated original intent is not replaced by a default model and creates no task.
- Evidence: Controlled selection-service and task-service calls and Bot state writes. The shared resolution algorithm is covered by Provider integration tests; this case is not claimed to have sent a real model request.
- Status: manual-review pending; the scope basis is Todo87, and the external Feishu network does not participate.

### BOT-E2E-SR99: Subsequent selection for a bound Session

- Setup: The Bot is bound to an idle Session; the Session's original selection is a personal-plan model/high, and the shared View returns the Team same model/high or unavailable; the Bot stores no second post-binding selection.
- Action: Receive the next ordinary message from the Bot.
- Assert: The shared View is called only with the Session's original selection; when available, the complete effective selection enters the actual send parameters; when unavailable, nothing is sent, no default replacement happens, and neither the original selection nor the Bot draft is rewritten.
- Evidence: A synthetic harness proves the Bot consumption boundary; W99-E03/E06 already passed production Task adapter and actual stdio Worker requests and cold recovery in Pro. The IM API remains an isolated stand-in and no real Feishu tenant is claimed; see the Todo99 review ledger.
- Status: accepted, manual-review pending. `/model` is ruled to immediately modify/save the same Session, with the complete pipeline contract in W99-E06.

### BOT-E2E-SC-01 Feishu single-card timeline lifecycle

- Setup: A bound Feishu private-chat Bot with `replyMode=streaming_card` and a Chinese locale; the mock provider returns fixed tokens, message ids, and reaction ids.
- Action: A Feishu callback submits an ordinary message marked `E2E_BOT_STREAMING_CARD_LIFECYCLE`; the task successively produces text, tool start/completion, text, tool start/completion, final text, and `task_complete`.
- Assert:
  - The callback enters the shared business pipeline and creates one task;
  - The provider creates only one Card JSON 2.0 and later only PATCHes the same message id;
  - The timeline is strictly `message → tools → message → tools → message → terminal status`;
  - The latest running tool block is expanded and all tool blocks collapse at terminal state;
  - Tools show only compact summaries; the summary formatter may extract safe path/command hints but does not expand complete input objects or leak output, stdout, stderr, or raw JSON markers;
  - The Typing reaction is established during the running stage and deleted after the terminal event;
  - The subscription uses `bot-channel-continuous` and does not request replayable snapshot/gap recovery.
- Evidence: Task service calls, stream subscription parameters, the Feishu mock HTTP request sequence, and the final Card JSON.
- Fixture: `packages/desktop/test/e2e/fixtures/bots/feishu-streaming-card-lifecycle.json`.
- Status: `formal`.

## Accepted and automated supplementary cases

| Case ID       | Candidate                                                                                      | Status | Reason                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------ |
| BOT-E2E-AQ-01 | AskUserQuestion multi-select/custom updates in the same card                                   | formal | Controlled elicitation and callback fixtures                                                     |
| BOT-E2E-IL-01 | Blocking interaction cuts the streaming card and retains the final interaction card            | formal | Controlled stream + Feishu HTTP request sequence                                                 |
| BOT-E2E-RT-01 | Two local hosts contend for the same Feishu runtime lock                                       | formal | Real file-lock owner/contender/takeover evidence                                                 |
| BOT-E2E-RT-02 | An attached remote host does not start the provider runtime                                    | formal | Startup state and zero provider network request evidence                                         |
| BOT-E2E-PV-01 | Feishu/Lark domain isolation                                                                   | formal | Complete origin assertions against the same HTTP mock                                            |
| BOT-E2E-RW-01 | A disconnected remote workspace neither reconnects nor falls back locally                      | formal | Remote service call counts and zero task-call evidence                                           |
| BOT-E2E-CR-01 | After a Bot creates a scheduled task, execution results push back to the original conversation | formal | Host injection, persistence reopening, subscribe-before-dispatch, and provider outbound evidence |
| BOT-E2E-CF-01 | A bound Feishu long-connection failure shows a diagnosable state                               | formal | Joint evidence from real Desktop UI, runtime state, and binding relationships                    |

## Pruning

| Decision     | Combination                                                         | Classification | Basis                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| BOT-PRUNE-01 | streaming card × Telegram/Weixin                                    | pruned         | `streaming_card` is a Feishu/Lark provider capability; other providers keep their original reply semantics                                            |
| BOT-PRUNE-02 | streaming card × mobile replayable recovery                         | pruned         | The Bot task stream is fixed as `bot-channel-continuous`                                                                                              |
| BOT-PRUNE-03 | Single-card rendering × multi-host runtime lock                     | pruned         | Their state owners and failure evidence differ, and merging them would reduce failure localization                                                    |
| BOT-PRUNE-04 | Bot lifecycle × plan approval dialog rendering                      | ignored        | An adjacent commit in this branch, not part of the Bot provider delivery contract                                                                     |
| BOT-PRUNE-05 | Automation pushback × intermediate streaming messages               | pruned         | Scheduled tasks push back only the `summary_changes` terminal state, avoiding group or private chats being flooded by tool processes                  |
| BOT-PRUNE-06 | Automation pushback × mobile replayable recovery                    | pruned         | Pushback continues subscribing to `bot-channel-continuous` and does not enter the mobile gap/snapshot recovery pipeline                               |
| BOT-PRUNE-07 | Connection-failure UI × duplicate Desktop coverage for unbound Bots | pruned         | The unbound branch already has a component contract; Desktop E2E focuses on the conflict state where binding relationships and runtime errors coexist |

### BOT-E2E-CF-01 Bound Feishu long-connection failure state

The current case loads from case-local `bot-config.v3.json`; after enabling through the real UI it checks the v3 write and binding retention.
One-time old-file import, the old strict Reader, and rollback bytes are verified by `botsStorageV3.test.ts`.

- Setup: In an isolated Desktop E2E configuration, prepare a Feishu Bot with an existing `providerUserId` but without its credential, so the provider runtime deterministically enters error; the real Feishu network is not accessed.
- Action: From "Mobile remote control → Bot management", enter the real Desktop dialog, enable the Bot, wait for the runtime refresh, and reopen the dialog.
- Assert: The left summary shows a Feishu connection failure; the right status shows "Connection interrupted" rather than "Connected"; the error detail indicates the long-connection cap or Feishu service busyness and suggests binding a new bot if failures persist, while retaining the "Unbind" entry.
- Evidence: Bot configuration under an isolated HOME, real Host runtime status, Desktop renderer DOM, and failure screenshots.
- Boundary: Only the Desktop `desktop-continuous` management UI's runtime projection is verified; no mobile `web-remote-replayable` session is created and no real Feishu WebSocket is depended on.
- Status: `formal`, passed Desktop manual acceptance and promoted.

### BOT-E2E-CR-01 Bot-sourced scheduled task terminal pushback

- Setup: Prepare a bound Feishu private-chat Bot and send a message in a real workspace that triggers `CronCreate`; the mock Feishu provider records all outbound requests. Weixin reuses the same delivery target / watcher contract, separately proven by a provider service integration test for `/sendmessage` terminal outbound.
- Action: Create an automation, close and reopen the automation repository to prove the target is persisted; the scheduler restores the bound task, registers the Bot watcher, and sends one controlled automation prompt, injecting `task_complete` and `task_error` respectively.
- Assert:
  - The Bot prompt turn carries the Host-injected `{ provider, botId, providerUserId, chatType }`, which ordinary UI prompts do not carry;
  - `CronCreate` parameters do not expose the Bot target, and the automation protocol reads and persists it only from the active turn;
  - After the repository reopens, the target is still readable by `automationId + workspaceKey`, with dirty JSON degrading to no target;
  - The scheduler completes the `bot-channel-continuous` subscription before `sendPrompt`;
  - Completion sends only the final result and change summary to the original conversation, and error sends only one failure message;
  - Bot deletion, disabling, provider mismatch, or provider outbound failure records only a warning without changing the automation run's dispatch and settlement;
  - `workspaceIdentity` runs through remote workspaces and cannot be matched by `workspacePath` alone.
- Evidence: Formal Desktop E2E proves V4/legacy protocol payloads, sqlite reopen reads, task service call order, stream subscription parameters, and mock Feishu provider HTTP requests; Weixin `/sendmessage` is proven by the provider service integration test in `packages/services/test/botsService.messageFlow.test.ts`.
- Boundary: Bot pushback creates no independent runtime; desktop remains `desktop-continuous` and mobile remote control remains `web-remote-replayable`.
- Status: `formal`.

### BOT-E2E-IL-01 Feishu/Lark interaction and streaming-card segmented lifecycle

- Setup: A Feishu/Lark private-chat Bot with `replyMode=streaming_card`; the task first produces ordinary Agent body text, then produces AskUserQuestion or Plan approval.
- Action: The user advances the questions and completes the interaction, after which the Agent continues outputting body text; task error/stop during the interaction wait is also covered.
- Assertions: The old streaming card retains only pre-interaction Agent content and enters a sealed state with no Running status; in-progress AskUserQuestion accumulates as "submitted Q&A → separator → current pending question", with the current question's draft not entering the answered area; the WebSocket action handler must synchronously generate the sole `card.raw` from the business callback's returned complete outbound, containing the new question token, without additionally executing `card_update_token`, message PATCH, POST, or DELETE; after completion, cancellation, or task termination the interaction card remains as a buttonless read-only card; post-interaction Agent content creates a new streaming card; no question, answer, or Plan body text backfills the old/new streaming cards.
- Evidence: Feishu message POST/PATCH/DELETE order, Card JSON 2.0 payloads, message id segmentation, and task stream events.
- Boundary: The Bot fixedly uses `bot-channel-continuous`; it does not extend to desktop `desktop-continuous` or mobile `web-remote-replayable` session recovery semantics.

## BOT-E2E-DT-01 Deleted-task automatic recreation (ZCT-2096089929570893824)

- Status: pending; case `packages/desktop/test/e2e/bots/runtime/bot-deleted-task-recovery.test.ts`.
- Setup: A bound Feishu Bot points at an old task in the deletion tombstone, retaining old interaction state; the mock provider records notification requests.
- Action: An ordinary message enters the provider callback, then the same message id is redelivered.
- Assert: The old task is not restored; exactly one task is created and bound in the same workspace; old interactions are cleaned up; one prompt explains the deletion, recreation, and non-inheritance of context; the original message dispatches only once; the Desktop created broadcast points at the new task; the subscription remains bot-channel-continuous.
- Fixture: Case-local synthetic metadata, with deletion state and provider HTTP provided by deterministic fixtures; the user's bot is not accessed.
- Regression boundary: The deletion index may be read separately at subscription recovery and message admission stages; redelivery deduplication verifies creation, dispatch, and notification each happen once, without constraining internal read counts.
- Unit boundary: Local/remote identity, not-deleted but list-invisible (including archived/pinned), index read failure, creation failure, notification failure, and Chinese/English. Archived-only behavior remains as-is.

### BOT-E2E-DF-01 Feishu reply delivery failure and recovery

- Status: pending. Spec: `packages/desktop/test/e2e/bots/delivery/feishu-delivery-error.test.ts`.
- Setup: bound private Feishu bot; synthetic HTTP business failure with code/msg/log_id.
- Action: private command reply fails, then a subsequent reply succeeds; input from a group that has not enabled the bot and does not mention it is ignored.
- Assert: status exposes deliveryError without misreporting a WebSocket failure; error clears after successful delivery; private outbound uses open_id; ignored group input produces no reply, provider write, task creation, or prompt dispatch.
- Evidence: service/provider HTTP and status projection; UI rendering is separately unit-tested. No claim of live Feishu tenant reproduction, mobile device validation, or DOM end-to-end coverage.

DF-01 verification (2026-09-07): macOS Desktop WDIO passed (`desktop-e2e-20260907040958265-p60496-c535b8967f7e59a1`). HTTP 200/400 business failures, body/header log ID, update rejection, streaming circuit status, and localized error rendering are covered by 124 passing unit tests. Typecheck, Desktop E2E typecheck, and lint passed (43 warnings, 0 errors). Pending case is not promoted. Live Feishu, Windows/Linux, mobile devices, and delivery-failure DOM interaction remain unverified; existing connection-error DOM regression CF-01 passed in macOS Desktop WDIO.

## BOT-E2E-RW-02: R3 stable / legacy Bot identity

- Accepted: A handshaked Source and the current window's remote session are online while the fallback snapshot remains legacy; model/task entries are requested separately with stable and legacy Bot contexts.
- Assertions: Both entries normalize to the same stable scope; no false disconnect is reported, no local task is called, and no extra Host/Agent is created; an authorized-only old identity after upgrade remains restricted to the same Source.
- Controls: Same path with different Sources, rebinding an old line, a preferred Profile differing from the online line, disconnect/reconnect generation changes, concurrent task/model lookups, late ports, and dispose.
- Primary evidence is a real-module chained probe and Bot service synthetic E2E; no claim is made that real Feishu/Telegram delivery is verified.

## Feishu group collaboration (accepted, pending automation)

- BOT-E2E-GR-01: two enabled groups and private chat retain separate task/configuration; member commands cannot switch tasks or approve. Group prompts carry trusted source to canonical admission; no legacy sendPrompt.
  Group command acknowledgements quote the exact incoming message using the provider reply endpoint, as required by the group reply contract; they must not be asserted as unquoted chat-id sends.
- BOT-E2E-GR-02: owner/member inputs queue during execution; cancellation affects the CLI item only; busy task switching reports running/queue/interaction reasons. After Desktop stop, stale Bot approval records do not block a new draft. Desktop and mobile show source/attachments from the same canonical rows and queue.
- BOT-E2E-GR-03: final summaries persist per delivery segment; unknown outcomes are not replayed; disabled/switched groups reject saved-result resend. No tool or streaming output enters group.
- BOT-E2E-GR-04: completed reply action bar shows compact recovery only for its own unresolved deliveries; clicking opens actions without repeating the result body, and resolving hides the icon; no persistent group-sync/shared-workspace banner. Saved-result retry never resubmits a prompt. Source labels support zh-CN/en-US and narrow layouts.
- BOT-E2E-GR-05: CLI-confirmed queue admission shows OneSecond, start replaces it with OnIt, completion/error replaces it with CheckMark/CrossMark, and cancellation/stop removes it. Late admission cannot overwrite terminal state; other members' reactions remain. Queue cards have one localized waiting/cancel row. Provider payload/service transition assertions and actual Feishu visual evidence must be reported separately.

GR-05 queue-card correction: persist the card's message ID and follow the input
through running and terminal states on the same card, removing cancel controls
after queue admission ends. Verify normal queue promotion to completion, delayed
card creation after completion, duplicate/late events, persisted target reuse and
revoked-group no-op. Live acceptance must let the second input execute normally;
cancelling the second input alone does not cover this regression.

These cases implement the accepted `bots-feishu-group-collaboration.md` contract. Synthetic provider HTTP and controlled task events are permitted for deterministic service integration evidence. Real CLI admission and renderer DOM assertions must be reported separately; mock task methods are not evidence of CommandInbox behavior. Real Feishu tenant permissions, mentions, attachment references, removal, and message restrictions require a real test group.

Group member display revision: GR-02/04 also checks the queue sender's name and
click-to-view full identifier. Provider tests cover paginated directories and
Feishu/Lark domains; UI tests cover historical name overlays and group isolation.
Live tenant permission and actual member-name rendering require separate evidence.

### BOT-UI-TP-PREPARATION: Preparation-state message bubbles

- Setup: Real preparation-state components and shared formal bubbles, including ordinary body text, overlong text, blank body text, waiting-to-stop, and failure.
- Action: Switch Chinese/English, light/dark themes, and desktop/mobile widths; switch a preparation input to failure; publish the formal message first, then clear the preparation state.
- Assert: Preparation messages belong to ConversationTurnGroup; the source row shows channel, name, and loading, hover/focus tooltips show preparation state, and the bubble retains only body text; formal body folding/expansion is reused without empty bubbles/horizontal overflow; a failed temporary row is removed as a whole without showing errors, retry, isolated sources, or blank turns; after the same-ID formal message arrives the preparation state hides while other inputs remain.
- Status: Browser component candidate; this does not represent real Desktop, mobile replayable, or Feishu platform E2E.

### BOT-E2E-PS-01 Single-chat cross-input-device continuous pushback

- Setup: Isolated Feishu, Telegram, and Weixin provider HTTP; persistent task binding and a bot-channel-continuous service subscription.
- Action: The same task successively receives IM, desktop, and mobile turns and runs again after completion; late output is injected after disabling.
- Assert: Each turn replies once, Feishu cards do not overwrite previous turns, the subscription is retained after terminal state, and there is no outbound after disabling.
- Evidence: A controlled-stream service-to-provider-HTTP Desktop runner case; synthetic inputOrigin is not treated as real mobile/CLI input evidence.
- Status: pending, `bots/delivery/bot-private-task-sync.test.ts`.

### BOT-E2E-RD-01 Private-chat same-message redelivery without duplicate enqueueing

- Setup: Isolated Feishu, Telegram, and Weixin private-chat bound tasks. The task service stand-in replies by the CLI command ledger: the same commandId first returns `accepted` and on resubmission returns `duplicate` without opening a new round; task snapshot state is controlled by the case. Feishu reaction POST returns `reaction_id` per the real response (the shared stand-in matches message interfaces first and cannot obtain that field).
- Action:
  - Idle redelivery: Message A submits and ends the first round (while a Bot-initiated round is unfinished, a new private-chat message is rejected as "task running"), with the snapshot `completed`; A enters business processing again, simulating redelivery after the deduplication window expires or before cursor commit; then new message B is sent.
  - Running redelivery: The first round likewise ends, but the snapshot is `running` (another round is still executing in the session); A enters business processing again; finally the executing round is ended.
  - Attachments: The same message with an image attachment is submitted twice.
- Assert:
  - The redelivered `sendPrompt` uses the same traceId as the first (i.e. the v4 `sendText` commandId), while B uses a new ID.
  - After idle redelivery returns `duplicate`: `completed` is broadcast to desktop; Telegram/Weixin stop sending Typing beyond one resend cycle (4 seconds); Feishu deletes the Typing reaction; B is not rejected as "task running".
  - After running redelivery returns `duplicate`: `completed` is not broadcast, Typing continues, and the Feishu reaction is not deleted; after that round ends, Typing stops by the original terminal path.
  - The two attachment-input submissions use different random IDs.
- Evidence: Submission parameters from the service to the task service stand-in, broadcast events, and channel Typing requests. No real CLI was run to return `duplicate` (an existing protocol contract), and this does not represent real channel redelivery.
- Status: formal; `bots/delivery/bot-private-redelivery.test.ts`, confirmed promoted by the user on 2026-11-10.

### BOT-E2E-RD-02 Polling failure logs and backoff

- Setup: A Weixin runtime with a failing injected `getupdates`; a Telegram runtime whose business callback returns failure. Both use stand-in locks and stand-in loggers.
- Action: Start polling and let it fail continuously; Weixin additionally runs a "failure, failure, successful submission, then failure" set and disposes during the backoff wait.
- Assert: Each failure writes one warn log carrying the Bot ID, consecutive failure count, next retry interval, and error information; the second retry interval is longer than the first; the Bot keeps polling without skipping failed batches. After one batch submits completely successfully, the next failure backs off again from 5 seconds; dispose during the backoff wait returns within 2 seconds.
- Evidence: Call times and logs at the runtime dependency-injection boundary. This does not represent real channel networks.
- Status: formal; `bots/runtime/bot-polling-retry-backoff.test.ts`, confirmed promoted by the user on 2026-11-10.

### BOT-E2E-MN-01 Native channel mention replies

- Status: formal; `bots/channels/feishu-channel-mention.test.ts`, confirmed promoted by the user on 2026-10-08.
- Setup: An enabled Feishu/Lark group; deterministic native target nodes and task admission.
- Action: An explicit extra reply references that input's refId, the same toolCallId is repeated, then an unknown ref is requested.
- Assert: Same-group/topic native quote + body at; stable receipts, with repeated calls adding no HTTP; unknown targets send nothing.
- Evidence: Service → durable delivery → provider HTTP; this does not represent the model choosing tools on its own or real Feishu client notifications.

BOT-UI-MN: Real formal bubbles, preparation bubbles, and queue components show channel chips at 390/1200px in light/dark themes;
ordinary @ text has no channel node, with no horizontal overflow and no platform ID displayed. Component browser tests do not equal real mobile replayable device verification.

## Branch acceptance completion (2026-09-23, accepted)

Scope: Group chat, topics, materials, pushback, settings UI, and channel tools of the Feishu group collaboration branch relative to staging.
The user has confirmed implementing coverage completion for the whole branch; duplicate success receipts remain as-is without added deduplication assertions.
State owners: CLI CommandInbox manages admission/execution, Bot Host manages binding, materials, and delivery, and the UI only projects; no new queue is created.

| Case                | Setup → Action → Assert                                                                                                                                                                                                     | Evidence and status                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| BOT-E2E-TP-04       | A real CLI topic is running → the Bot receives a new message → the old run stops automatically, continuation follows the authoritative terminal state with zero queueing, and old output does not impersonate the new round | Host/CLI/model HTTP, pending                                                 |
| BOT-E2E-TP-05       | A received history file index → real ReadTopicResource → Host validates and downloads, and the CLI receives the correct file; other tasks/invalid authorization do not download                                             | Host/CLI/simulated platform HTTP, pending                                    |
| BOT-E2E-FN-01       | Terminal state after tool output contains the complete body → adapter reconciliation → the complete result pushes back only once; ordinary conversation remains normal                                                      | Adapter/real stream/platform outbound, pending                               |
| BOT-E2E-MN-02       | A real CLI triggers ReplyToChannel → native mention succeeds → client continuation looks up new targets by name, with no botGroupSource and no default approval popup                                                       | Host/CLI/simulated platform HTTP, pending                                    |
| BOT-E2E-GR-02       | Group input received while running → cancellation and normal promotion execute separately → FIFO, original sources, same-card terminal state, and no duplicate input                                                        | Adjusts the existing runtime case                                            |
| BOT-E2E-GR-UI-01    | Two bots/two groups → settings toggles, failure, and recovery → isolation, persistence, no backfill sends                                                                                                                   | New UI candidate                                                             |
| BOT-E2E-PS-01       | A private-chat bound task → IM/desktop/mobile continuous turns and restart → one pushback per round with explicit failure retry                                                                                             | Extends the existing candidate; simulated origin does not count as mobile UI |
| BOT-E2E-MN-01/TP-03 | Groups/topics and multiple identities → replies and administrator operations → quote, conditional @, administrator reminders, and idempotency                                                                               | Extends existing service candidates                                          |

Pruning: Feishu/Lark platform differences are covered by service candidates on both platforms, with the real CLI main pipeline prioritizing Feishu; all platforms and themes are not mechanically crossed.
Themes/widths are verified by component browsers; real mobile replayable, SSH identity, and platform tenant notifications are recorded separately and cannot be substituted by narrow screens or stubs.
New cases in the initial verification stage remain manual-review/pending; after user confirmation on 2026-09-23, the following four new specs are promoted without entering Docker/CI.
Case-local fixtures and the canonical manifest are completed first, then controlled replay runs; all platform requests are isolated without using the user's Bot.

This round's new formal cases (confirmed by the user on 2026-09-23):

- `conversation-session/session-control/conversation-session-bot-channel-worker.test.ts`: MN-02 + FN-01, real CLI native mentions, source-free client continuation, and terminal completion of lost text deltas.
- `conversation-session/session-control/conversation-session-bot-topic-worker.test.ts`: TP-04 + TP-05, real running-state automatic stop continuation, tool results, and managed attachment byte validation.
- `conversation-session/session-control/conversation-session-bot-continuous-worker.test.ts`: GR-02 normal promotion + PS-01 IM/desktop continuous subscription.
- `bots/channels/feishu-bound-groups-ui.test.ts`: GR-UI-01 real Desktop RPC/persistence and group/bot isolation.

The above paths are all relative to `packages/desktop/test/e2e/`. The new worker formal cases use a real CLI/production Host services, with Bot repo and platform HTTP as isolated fixtures, and cannot be called Electron UI or real tenant verification.
PS-01's restart, failure retry, and rebinding continue to be covered by `botsService.privateSync.test.ts`; simulated mobile sources do not upgrade into real mobile proof.
GR-UI-01's failure/concurrency/late callbacks and disabled bots continue to be covered by `botBoundGroupsInteraction.test.ts`, with this round's Desktop case proving only the real successful save path.
MN-01 adds same-task desktop continuation and cross-task rejection; TP-03 extends Feishu/Lark × conditional @ into four scenarios covering current-message quotes, approval reminders to administrators, and conditional reminders for ordinary Q&A; model inheritance continues to be verified by `botsService.groups.test.ts`.

### BOT-E2E-TP-06: Other-bot topic input

- Setup: A human has ingested a topic and started a controlled streaming task.
- Action: Another bot's topic message is parsed through the real Provider, followed by the current bot's own message.
- Assert: The other bot's message stops the old run, then submits to the same task and replies; its own message produces no input.
- Evidence: Reuses TP-04's real Host/CLI, controlled model, and platform stand-ins; native push and real tenant permissions await manual verification.
- Status: accepted; implementation and regression evidence are in the coverage matrix.

Bot received-event regression: a real event's sender_type=bot maps to the internal app; an enabled ordinary group's native @
can submit, while not-enabled/no-@ does not submit; topic continuation retains active validation, deduplication, own-echo, and control-command isolation.
TP-04 uses bot events through Provider → Host → CLI → platform reply; the history interface still uses app.
