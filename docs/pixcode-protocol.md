# PixCode Protocol (Current Facts)

PixCode Protocol is the sole Agent protocol among App, Host Process, and `pixcode-cli`. Current chat main paths use V4 conversation topics, authoritative projections, and command inboxes; old session schemas retained in `packages/shared/src/pixcode-protocol/index.ts` serve only not-yet-deleted compatibility calls and are not entry points for new features.

## Core Constraints

- Protocol entities uniformly use `session`; product-layer historical `taskId` equals `sessionId` in chat main paths.
- The CLI is the conversation fact source. Message rows, run phases, queues, interaction requests, model configuration, usage, goals, and control capabilities all come from `ConversationSnapshot`.
- The UI owns only purely local display state such as drafts, scrolling, focus, and panel expansion, without maintaining second authoritative messages or queues in renderers.
- Desktop uses `desktop-continuous`, mobile remote control uses `web-remote-replayable`. Both profiles share the same CLI projection, but recovery semantics must not diffuse into each other.
- Mobile `/remote` only attaches to existing Hosts/CLIs, without creating standalone Agent runtimes.

## Transport Topology

```text
Renderer
  │ MessagePort RPC
  ▼
Host Process
  │ stdio NDJSON
  ▼
pixcode-cli app-server
  ├─ command inbox
  ├─ ProductProjection reducer
  └─ conversation topic publisher
```

stdio NDJSON frames only by LF byte `0x0a`; write frame format is fixed as `JSON.stringify(message) + "\n"`. Readers may tolerate frame-tail CRLF, without trimming or rewriting in-frame strings.

## V4 Read Path

Clients subscribe to `conversation/<sessionId>` topics. Subscribe ACKs themselves embed no snapshots; servers then deliver initial/recovery snapshots or continuous deltas by subscription watermarks, logEpochs, and delivery profiles:

```text
subscribe(topic, baseSeq, baseLogEpoch)
  ├─ base continuable ──> delta(fromSeq, toSeq]
  └─ base invalid   ──> snapshot + subsequent deltas
```

`ConversationSnapshot` is a complete recoverable view containing:

- Session metadata and phase;
- `rows.window` message/tool/marker rows;
- `queue` and `inputRouting`;
- Pending interactions;
- Model, mode, thought, and follow-up configuration;
- Usage, goals, background work, and control availability.

Clients may apply deltas only consecutively by seq. Duplicate or late frames silently discard, with gaps resubscribing and converging by snapshot. Desktop continuous does not splice mobile replayable runtime recovery messages.

## V4 Write Path

All user intent sends through `v4/command`. Envelopes include stable `commandId`, `clientId`, `sessionId`, optional `baseRevision` / `baseLogEpoch`, command types, and payloads. CAS commands require `baseRevision`, row-targeting commands also require `baseLogEpoch`; retries must reuse original `commandId`. The CLI adjudicates idempotency, epochs, CAS, and product guards through command inboxes.

The current command set takes `packages/shared/src/pixcode-protocol-v4/command.ts` as the sole type fact source, with main groups as follows:

| Group                 | Commands                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Session/input         | `createSession`, `createSelectionSideSession`, `sendText`, `sendGoalCommand`, `renameSession`, `deleteSession`                       |
| Generation control    | `stop`, `compact`, `retryTurn`, `editUserQuery`, `forkAssistant`                                                                     |
| File rewind           | `applyFileRewind`                                                                                                                    |
| Queue                 | `sendQueuedNow`, `lockQueueItemEdit`, `editQueueItem`, `releaseQueueItemEdit`, `reorderQueueItem`, `deleteQueueItem`, `setAutoDrain` |
| Configuration         | `switchModelConfig`, `switchCollaborationMode`, `setFollowupMode`                                                                    |
| Goal/background work  | `pauseGoal`, `resumeGoal`, `cancelBackgroundWork`                                                                                    |
| Blocking interactions | `resolveInteraction`, `snoozeInteractionAutoResolution`                                                                              |

`lockQueueItemEdit`, `releaseQueueItemEdit`, `editQueueItem` attachment/configuration/`editorId` fields, and `editUserQuery` `mode`/`planEnabled` fields belong to queue frozen editing; see [Composer Edit Mode](ui/composer-edit-mode.md). `editQueueItem` does not require `baseRevision`, with concurrency protection borne by edit locks.

`session/steer`, `session/rewind`, and standalone rewind commands have been deleted. Guided input is adjudicated by `sendText` + `inputRouting`/follow-up mode; retries and edits use `retryTurn` and `editUserQuery` respectively; workspace file undo uses `applyFileRewind`, without implicitly truncating conversation history.

ACK states are `accepted | rejected | stale | duplicate | noop | failed`. ACKs denote only command adjudication results; final UI state must follow authoritative projection reflux carrying `sourceCommandId`.

## sessions-index and workspace-config

Beyond conversation topics, V4 also provides two workspace-level conflated topics:

- `sessions-index/<workspaceId>`: session-list activity summaries; organization state such as pin/archive/group/unread still reads from tasks-index and joins on clients.
- `workspace-config/<workspaceId>`: configOptions such as models/modes plus slash command catalogs; it serves drafts and toolbar catalogs without overriding bound sessions' `snapshot.config`.

Both own separate seq/logEpoch/subscription recovery, without sharing conversation watermarks or substituting workspacePath for remote workspaceIdentity.

## Queue Semantics

CLI runtime command queues are the sole authoritative queues. Ordinary input and `/goal` while running are decided at CLI admission boundaries by `inputRouting` to execute immediately, enqueue, guide, or require user handling of held queues. Desktop and mobile do not each maintain accepted queues.

The UI may show transient optimistic displays, but deletion, editing, immediate sending, ordering, and auto-drain must send corresponding V4 commands and await snapshot/delta convergence.

Input writes to `session_input` lifecycle ledgers before execution; they serve promotion atomicity and cross-restart deduplication, not persistent queues automatically resuming execution after restarts. Unpromoted admitted input at CLI restart explicitly becomes discarded, with clients only prompting users to confirm resending.

## Process and Workspace Isolation

One App can run multiple workspace windows; each window has an independent Local Host, with remote connections hosted by Remote Hosts in that window's scope. All Hosts isolate workspaces by `workspaceKey = workspaceIdentity?.trim() || workspacePath`, with each workspaceKey starting at most one chat CLI process:

```text
App
  └─ workspace window
      ├─ Local Host
      │  ├─ workspaceKey A ── pixcode-cli A
      │  └─ workspaceKey B ── pixcode-cli B
      └─ Remote Host(s)
          └─ remoteSessionId / attachment ── workspaceKey C ── pixcode-cli C
```

`workspacePath` serves only filesystem and command cwd; identity, caching, queues, session binding, and cross-process association must use workspaceKey. Remote workspaces must carry through `workspaceIdentity` and `remoteSessionId`.

## Provider Configuration

Host `modelProviderService` is the provider registry configuration source; the CLI is the fact source for sessions' current models and runtime state. Hosts sync revisioned registries to corresponding workspace CLIs. Chat UI constructs selectable models from app/workspace config catalogs and reads current configuration from conversation snapshots; endpoints and API keys do not enter snapshots or resend with each input. Drafts may read global last selections under workspaces as create/prewarm seeds, without overriding existing sessions.

Mid-run configuration switches affect the next turn by default. Secrets do not enter snapshots; remote workspaces also use the same provider-registry commands, without depending on old configuration files.

## Compatibility Turn-Start Events

CLI-internal `TurnStarted.isFirstMessage` serves only first-message attribution, transmitted through independent V4 telemetry notifications. Mappers for old `session/event` and `session/events` must remove this field, without passing internal fields verbatim to old Apps' strict schemas, otherwise running-session summaries and plugin reads/row subscriptions fail whole-page validation. Mapping must not modify original events; internal persistent facts and V4 telemetry still retain `true` / `false`, with omission remaining unknown. Other old-protocol fields, strict validation, and both deliveryKind delivery semantics remain unchanged.

Receivers separately tolerate old senders: CLIs after 8172e49580 and before 148827e6dc place this field verbatim into `turn.started` (for example, old CLIs on remote devices). App `pixcodeTurnStartedEventPayloadSchema` therefore declares `isFirstMessage` as an optional boolean and ignores it, avoiding whole-event discarding (discovered 2026-11-17 mac E2E: Bot turn mixing, running-session summaries, and plugin session reads failing). Current CLIs still do not send it per above; this compatibility does not change sender rules. Regression: CLI `session-mapper-turn-payload.test.ts` bypasses mappers to directly parse events with `true`/`false`/omitted values.

Regression must cover first, subsequent, and omitted attribution, plus event replay and both deliveryKinds; V4 telemetry continues verifying attribution enters only independent admissions without polluting old started notifications.

## Compatibility Tool Scheduling Events

Old `session/event` paths still receive CLI-emitted `tool.updated(kind=scheduled)`. Its optional `assistantMessageId` denotes owning assistant messages and must pass App strict validation with retention; old events without this field remain compatible. When present, fields must be non-empty strings, with other unknown fields still rejected. Both complete `input` and `inputOmitted/inputRef=model_stream` scheduling payloads follow this contract.

A 60-turn Feishu long task on 2026-09-07 exposed consumer-side schemas omitting this field: the CLI sent normally, but Hosts discarded whole scheduled events for `Unrecognized key: assistantMessageId`. This only completes existing compatibility fields, without new chat capabilities or changes to V4 projections, workspace isolation, desktop-continuous, or web-remote-replayable delivery and recovery boundaries.

Regression must cover both deliveryKinds, both input forms, omitted-field compatibility, and illegal/unknown-field rejection.

## Modification Rules

- Before modifying protocols, first change schemas, pure functions, and specs in `packages/shared/src/pixcode-protocol-v4/`.
- Protocol changes must simultaneously verify CLI reducers, Host transports, desktop continuous, and mobile replayable.
- Prohibit copying session/task/stream/queue/snapshot business state in UI, relay, or Electron main.
- Old `packages/shared/src/pixcode-protocol/index.ts` may only shrink compatibility surfaces, without carrying new chat capabilities.
