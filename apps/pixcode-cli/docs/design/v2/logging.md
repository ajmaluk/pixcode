# Logging and Trace

PixCode's log is not a collection of debugging output, but an observable contract of the agent runtime. All session, turn, message, model request, tool call, permission, storage operations and external I/O must belong to the same top-level `traceId`, and the call chain is restored through `spanId` / `parentSpanId`.

## Target

- Each top-level task creates a stable `traceId`, which covers the entire session's task chain by default.
- Each turn, model request, tool call, permission, adapter I/O creates its own span.
- Session event is the recoverable source of truth, structured log is the diagnostic index, and trace span is the timing and call chain.
- Logs do not save keys, tokens, complete prompts, complete tool input and output, or private content by default.
- Both core and adapter receive explicit `ExecutionContext` / `TraceContext` and must not generate unrelated traces in the middle.

## Three-layer output

### Session Event

The append-only session event records recoverable state, including user messages, model results, tool lifecycle, permission lifecycle, compact boundary, and errors. The event must contain:

- `eventId`
- `sessionId`
- `turnId`
- `traceId`
- `sequenceNumber`
- `timestamp`
- `type`
- `payload`

### Structured Log

Logs are used for troubleshooting and auditing indexes and are written to JSONL by default. Minimum fields per line:

- `timestamp`
- `level`
- `event`
- `message`
- `module`
- `traceId`
- `spanId`
- `parentSpanId`
- `sessionId`
- `turnId`
- `toolCallId`
- `durationMs`
- `status`
- `error`

The log payload must first pass through the reactor. Default sensitive keys include `apiKey`, `token`, `authorization`, `cookie`, `password`, `secret`, `credential`.

Error logs must maintain a diagnosable chain of causes. For any error written through `logger.error(message, error, context)`, the `error` field in JSONL must contain at least the `name`, `message`, stable `code` / `type` (if present) of the outer error, and recursively record the same summary of `cause`. The structured `context` on the error object must also go into the log and pass through the redactor. `turn.failed` cannot just leave `UNKNOWN_ERROR`, it must be possible to locate the original failure reason directly from the log, such as the provider missing API key, illegal model request, permission denial or tool execution failure, without querying the session storage.

User interfaces such as CLI/TUI must also be aware of the deep state of the system: when the entry layer displays errors, waits, retries, permissions, models, tools, or I/O states, priority should be given to displaying stable status codes, actionable summaries, and safe cause chain summaries, rather than only displaying the outermost packaged errors. User-visible digests must undergo a privacy and key leak risk assessment, and the full payload still only enters the controlled log or debug path.

### Conversation Command Audit Index

Renderer logs are not the source of truth for conversational operations in production. Low frequency, user-initiated, and changing session history
V4 conversation command must write an `info` structured log after the Agent server completes the command side effects.
Make the default production JSONL direct to target operations while avoiding dependence on whether client logging is enabled. What this type of log proves is
The server has completed the corresponding command, which is not equivalent to proving that the user triggered it through a specific button or keyboard entry.

- `conversation.command.edit_user_query.completed`: Only after conversation rewind has been submitted and edited
  Logged after the canonical intent has been accepted. The fields contain at least `traceId`, `sessionId`, `commandId`,
  `clientId`, `targetRowId`, `targetEntityId`, `workspaceMode`, `intentKind`,
  `attachmentCount` and `status=completed`.
- `conversation.command.fork_assistant.completed`: only if stable fork has completed and gets child session id
  Record later. The fields contain at least `traceId`, `parentSessionId`, `childSessionId`, `commandId`,
  `clientId`, `targetRowId`, `targetEntityId`, `targetBoundaryMessageId`,
  `revisionAtDecision` and `status=completed`.

The above logs must not record `newText`, original query, goal objective, attachment content or other complete user input.
The rejected/failed result of the same command continues to be expressed by command ACK and unified error log. Failed requests cannot be
Mistakenly recorded as completed. edit/fork is a low-frequency life cycle operation for users, and the number of events per day in the production environment is much lower than that of message flow events.
So use `info` instead of `debug`.

### Model Stream Diagnostics

Both `generateText()` and `streamText()` must log locatable model SDK diagnostic logs. `model.sdk.generate.completed` has been used for non-streaming completion paths. In addition to `model.sdk.stream.completed`, the streaming path must also record `model.sdk.stream.failed` when an error is thrown in the stream iteration, and bring a diagnostic field at the same level as the completion log:

- `chunkCounts`
- `errorChunkCount`
- `lastChunkType`
- `finishReason`
- `rawFinishReason`
- `textDeltaChars`
- `reasoningDeltaChars`
- `toolCallCount`
- `usage`
- `error` (on failure)
- `errorAfterFinish` (`true` if error is thrown after `finish` / `message_stop`)

The goal of this type of log is not to change the control flow, but to expose tail faults such as "the response is completed but `ECONNRESET` / `aborted` appears again at the end of the connection", making it easier to reproduce and determine whether the provider cut off the flow, the agent reset, or the client misread additional errors after completion.

### Trace Span

span represents a timeable operation. Minimum fields:

- `traceId`
- `spanId`
- `parentSpanId`
- `name`
- `startedAt`
- `endedAt`
- `status`
- `attributes`
- `error`

P0 only requires local memory and logs to be available; the OpenTelemetry exporter, metrics, and external collectors are placed in subsequent telemetry phases.

## Start time-consuming log

The startup time is a structured log and does not enter session events to avoid writing diagnostic noise into recoverable session facts. All startup logs must use an existing logger/redactor, with concatenable `traceId`, `sessionId` (if existing), `module`, `event`, `stage`, `durationMs`, `status` and `context.totalDurationMs`.

`durationMs` represents the current phase time consumption; `context.totalDurationMs` represents the cumulative time consumption from the start of the startup process to the current log. The timing uses a monotonic clock, and log failures must not affect the startup process.

The app-server process startup records at least:

- `app_server.startup.started`: Entry started.
- `app_server.startup.config.completed`: Configuration loading is completed.
- `app_server.startup.session_store.completed`: session store opening is completed.
- `app_server.startup.connection.completed`: PixCode app-server connection is established.
- `app_server.startup.completed` / `app_server.startup.failed`: Total startup time.

PixCode app-server `session/new` logs at least:

- `app_server.session.new.started`: Receive new session request and create session trace.
- `app_server.session.new.validate.completed`: The request constraint verification of cwd, MCP server, additional directories, etc. is completed.
- `app_server.session.new.config.completed`: Initial mode, model, thought level parsing completed.
- `app_server.session.new.app.completed`: PixCode app/runtime creation is completed.
- `app_server.session.new.record.completed`: PixCode app-server session record registration completed.
- `app_server.session.new.commands.completed`: Available commands notification is sent complete.
- `app_server.session.new.completed` / `app_server.session.new.failed`: The total time taken by new session.

`createPixCodeApp()` also records the `bootstrap.app.startup.*` phases, covering configuration, runtime config, storage, MCP adapter, runtime construction and total time. When app-server creates an app, the same `traceContext` and `loggerFactory` must be passed into `createPixCodeApp()`, so that `app_server.session.new.*` and `bootstrap.app.startup.*` can be associated with the same `traceId/sessionId`.

## Hierarchical constraints

- `contracts` only defines `Logger`, `LoggerFactory`, `TraceContext`, `ExecutionContext`, `Span`, schema and port.
- `adapters` implement file log, console sink, redaction, directory parsing and future exporter.
- `bootstrap` creates logger factory, root trace context, and injects runtime.
- `core` only logs domain events and calls the logger/tracer port, and does not directly read environment variables, file system or console.
- CLI/TUI/SDK is responsible for displaying `traceId` and does not directly splice the underlying log format.

## Environment variables

All own environment variables use the `PIXCODE_` prefix:

- `PIXCODE_LOG_DIR`: Override the default log directory.
- `PIXCODE_LOG_CONSOLE`: When `1`, also write diagnostic log to stderr.

Log levels are not configured through environment variables. The caller can explicitly pass in the logger `minLevel` or adjust the level through the runtime interface of the logger factory; when not explicitly passed in, the development environment defaults to `debug` so that the local debug app can see `context.built` and `context_usage_snapshot`; the default is `info` for normal operation. Development environments are identified by `PIXCODE_RUNTIME_ENV=development` or the local source/tsx CLI entry; `PIXCODE_RUNTIME_ENV=production` and `PIXCODE_RUNTIME_ENV=test` explicitly use normal defaults. `NODE_ENV` does not participate in PixCode runtime determination to prevent user shell or package manager variables from affecting agent behavior. `PIXCODE_LOG_LEVEL` is not a supported environment variable surface and must be ignored after being set.

The default log directory is obtained through cross-platform directory parsing. For the first version, `{home}/.pixcode/cli/log` can be used. The default log file name is `pixcode-YYYY-MM-DD.jsonl`, in which the date uses the local calendar day of the machine instead of the UTC date; otherwise, the log will be written to the previous day's file when the local time zone such as Beijing time is started in the early morning, causing the log to be misjudged as missing when troubleshooting the startup time.

## Log retention and automatic cleaning

By default, only the last 7 local calendar days of structured log files are retained. Cleaning objects are limited to `pixcode-YYYY-MM-DD.jsonl` files that match the default log naming contract; other files, subdirectories, artifacts, session events, SQLite DB and debug products must not be deleted by the log cleaning task.

Log cleaning is not a boot gate, nor should it increase user-perceived startup latency. After `createPixCodeApp()` and PixCode app-server agent are started, a cleanup is scheduled in the background with a delay of 60 seconds through the logging adapter; it is not executed immediately before configuration loading, SQLite migration, runtime construction or PixCode Protocol connection. Short life cycle commands can skip this round of cleanup because the process exits.

The cleanup boundary is determined based on the local date in the file name and does not rely on mtime. Taking the local date `2026-05-08` as an example, keep the logs from `2026-05-02` to `2026-05-08`, and delete the matching logs from `2026-05-01` and earlier. Non-existent log directories, concurrent deletions, permission errors, or single file deletion failures must not affect the agent main process; failure only writes a structured warn, and contains the directory, file name, retentionDays, cutoffDate, and security error summary.

This capability does not add new environment variables. If you want to enable retention days or delay configuration in the future, you must first define the configuration level, priority, error behavior, and test coverage in this spec; capabilities that can be expressed using configuration files, CLI parameters, or session configuration should not be made into `PIXCODE_` environment variables.

##Default log payload boundary

`{home}/.pixcode/cli/log/pixcode-YYYY-MM-DD.jsonl` is the default positioning log. The goal is to answer "which session/turn/trace/protocol seq/event type went wrong at what time", not to save the complete protocol message, model streaming content or tool input and output mirror. The default log can record index, status, count, elapsed time, bytes, key list and short summary; it is not allowed to write full `protocolMessage`, full stream delta, full tool input/result, full stdout/stderr tail or full request/response headers in high frequency paths.

High-frequency events must be summarized and written:

- `event_store.appended` does not write default logs one by one for `model_streaming`, `tool_call_progress`, `streaming_tool_ledger_updated`, `model_network_status` and other events with the same frequency or approximately the same frequency as the message flow; it is aggregated into `event_store.appended.summary` according to session/turn/event type and recorded `firstSessionEventSequenceNumber`, `lastSessionEventSequenceNumber`, `eventCount`, `payloadBytes`, `payloadKinds`, `firstEventId`, `lastEventId` and flush reasons.
- PixCode Protocol's `session/event` sending log retains `deliveryKind`, `protocolSeq`, `eventId`, `protocolEventType`, `payloadKind`, `sessionEventType` and source event sequence; by default, only `protocolMessageBytes`, `protocolPayloadBytes`, `payloadKeys`, `payloadSummary` are recorded, without complete records `protocolMessage`.
-Context usage writes compact snapshot by default: total token/char, classification, message breakdown, number of contributors in each category and Top contributors. The complete `mcpTools`, `systemTools`, `skills`, `systemPromptSections` and the complete contributor details only belong to the explicit diagnostic log and do not enter the default daily log.
- `pixcode_protocol.process.memory_sample` reuses the 60s sampling beat of `process/resourceSample` to write process memory samples (`rssKb` / `heapUsedKb` / `heapTotalKb` / `externalKb` / `arrayBuffersKb` and resident session, event store row number, etc. counters), but only in heapUsed It is written when the change from the last disk write exceeds 5%, any counter changes, or it is 5 minutes since the last disk write; for gating and field caliber, please see the warehouse root `docs/monitoring/memory-diagnostics-log.md`. The sample does not contain session ids, paths or anything.

Error and warning logs can retain more context than debug indexes, but must still comply with size cap and sensitive information redaction: By default, priority is given to logging `errorMessage`, `code`, `statusCode`, `requestId`, `toolCallId`, `payloadBytes`, `tailBytes`, `outputPath` and other positioning fields; the original content is only allowed to appear in bounded tail or diagnostic products.

## Runtime propagation

1. The CLI or SDK generates root `TraceContext` when creating the app.
2. `AgentRuntime.executeTurn()` creates a turn span and passes the same `traceId` to the event store, model adapter, tool executor and permission service.
3. model/tool/permission only creates child span and does not create new root trace.
4. Adapter I/O must receive the current context, and the same `traceId` and the current `spanId` are recorded in the log.
5. The outbound network adapter must propagate the current `traceId` to the request header; model requests send `x-request-id`, `x-pixcode-trace-id`, `x-pixcode-session-type`, `x-query-id` (when query exists) and `x-session-id` (when session exists). `x-pixcode-session-type` can only be `main`, `subagent`, `side_chat` or `other`, and is only used for statistics and diagnosis. Fine-grained diagnostic information such as `turnId`, `spanId`, `parentSpanId`, etc. is only saved in status event, session event, trace span and structured logs, and does not enter the provider-visible HTTP header.
6. Error packaging must retain cause and use structured error fields in logs and session events.

`cause` logging should have an upper limit on depth and handle circular references; logging failures must not affect the main process. Logs may retain error messages and stable diagnostic fields, but may not log key values, full prompts, full provider response bodies, or unredacted headers.

## Acceptance

- Session events generated by the same prompt use the same `traceId`.
- The `traceId` received by the tool handler is consistent with the turn it belongs to.
- Outbound model HTTP request headers contain the same `x-request-id` and `x-pixcode-trace-id` as the model status event, and contain `x-pixcode-session-type` parsed by the call origin.
- CLI `--json` output contains `traceId`.
- The log file is JSONL, and sensitive fields are redacted.
- The `turn.failed` log contains the `name`, `message`, `code` / `type`, and redacted `context` of the outer runtime error and the original `cause`, allowing you to locate common failure causes without querying SQLite.
- TUI displays a safe cause chain summary when capturing a turn failure, allowing users to directly see deep failure status, such as `provider_not_configured`.
- Failure to write the logger file does not affect the agent main process.
- PixCode app-server `session/new` log covers validate/config/create app/register/notify commands/total phase, each phase log contains non-negative `durationMs` and the same `traceId/sessionId`.
- The log file name uses the local calendar day, `2026-05-05 02:46 +0800` must be written into `pixcode-2026-05-05.jsonl`, and cannot fall to the previous day's file because UTC is still `2026-05-04`.
- The scheduling log is retained and cleaned after the startup is completed. The default delay is 60 seconds. The `pixcode-YYYY-MM-DD.jsonl` of the last 7 local calendar days is retained at most. Failure to clean up will not affect the CLI/TUI/PixCode app-server main process.

## Message First Ring Attribution Fact

TurnStarted can be accompanied by `isFirstMessage`: from the current `queueItemId` (use inputId when there is no intent)
The corresponding persistent session_input is read, the admission sequence number starts from 0, and is not reset when canceled or dequeued. The first article accepts and
Run when turnNumber is 0 to confirm it is the first entry; when the old session lacks a complete admission history, it is omitted and does not affect the execution.
V4 maintains the original turn.started field set and sends an independent turn.admission notification carrying the identifier and
Original intent.admittedDelivery mapping; guide leaves unknown sendMode. Model request usage reuse
model.request.metrics, retain the missing/0 and cacheTokens fallback, and do not change the strict format of usage.delta.
For the complete semantics of the consumer side and the six completion properties, see
[Conversation Telemetry Specifications](../../../../../docs/monitoring/conversation-telemetry-v4.md#message-headline-attribution-2026-11-10).
