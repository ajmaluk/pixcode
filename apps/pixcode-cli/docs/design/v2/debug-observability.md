# Debug Observability App

`debug` is a development-specific side-viewing project built with React, Vite and Hono. It does not enter the agent runtime, does not change the prompt, session, tool, model adapter or cache policy, and only reads the logs, SQLite session data and session event JSONL that have been placed or explicitly exported by the agent.

## Target

- Press `traceId` to string together the session, turn, model request, tool call, permission, subagent and error events involved in a top-level task.
- Use Gantt charts to express concurrent execution segments within the same trace to avoid misinterpreting tool calls, model requests, and network requests as strictly serial.
- Visualize the composition of provider-visible context, at least display the number of characters, estimated number of tokens, and proportion of system prompt, skills, tools, and other sections.
- Display the overall hit status of prompt cache, including cache read/write token, estimated hit rate, and observable hit/miss status of text fragments.
- Display network requests in real time through local debug HTTP(S) proxy, and try to attribute by `traceId`, `sessionId`, `turnId`, `spanId`.
- Clearly mark the observation gap when the bypass data is insufficient, and propose events or artifacts that need to be supplemented to the agent runtime developer.

## non-target

- Not enabled for production users and does not pursue high concurrency, low latency, or long-term storage efficiency.
- The agent execution path is not modified, and implicit data is not obtained through monkey patch or hook provider SDK; the network proxy only observes traffic when the developer explicitly points the proxy environment variable of the process under test to the debug app.
- The complete prompt is not saved to the new persistence location by default; if the source data does not have complete content, the debug UI can only display metadata and gaps.

## Data source

### Structured log JSONL

By default, `{home}/.pixcode/cli/log/*.jsonl` is read, and a custom `logDir` can also be passed in through the UI/API. Log used for indexing:

- `traceId`, `sessionId`, `turnId`, `spanId`, `parentSpanId`, `toolCallId`
- `event`, `module`, `message`, `status`, `durationMs`
- safe metadata in `context`, such as section name, number of characters and number of tokens recorded by `Context built`

When the logger recognizes the default debug of the development environment, the runtime will write the debug level log of `event: "context.built"`, which contains the `name`, `source`, `chars`, `tokens`, `preview` and `content` of the context sections. This is an observable path during development; the default non-debug log level does not write the entire section content. The log level is not configured via `PIXCODE_LOG_LEVEL`; when these snapshots are required, the CLI under test should be re-run using the dev run mode.

Before each model request, the runtime will also write out `event: "context_usage_snapshot"` at the debug level. It is not a stable external API, but a JSONL observation event during development, used to display context occupancy in debug apps. Consumers who need a stable interface (such as extension plug-ins) use the query method of [Context composition](model/context-composition.md); both come from the same decomposition. Snapshots contain at least:

- `categories[]`: Occupancy grouped by system prompt, meta user context, skills, tool prompt, tool schemas, messages.
- `categoryBreakdown[]`: The default log only records the number of contributors and Top contributors in each group; section contributor records `name`, `source`, `injectionTarget`, `cacheHint`, tool contributor records tool name/server/readOnly/sideEffectScope, skill contributor records skill name/source/scope/path, message role contributor records role/count. This field is used to answer "who contributed the most in each round of context". The complete prompt/message/tool ​​schema text must not be written, and all contributors must not be listed without an upper limit.
- `mcpToolCount`, `systemToolCount`, `skillCount`, `systemPromptSectionCount`: The default number of log records, making it easy to determine whether the number of tools/skills/sections is abnormal.
- `messageBreakdown`: Message occupancy split by role.
- `tokenMethod`, `confidence`, `tokenizer`: source description of each token number. The current version uses local estimation `pixcode.estimateTokens.v1`, so `tokenMethod` is `estimated`; you can write `provider_count` when accessing provider token count later.

The complete `mcpTools[]`, `systemTools[]`, `skills[]`, `systemPromptSections[]` and the complete contributor details belong to explicit diagnostic mode or dedicated debug artifact; the default daily log only retains compact snapshot. In this way, "which category has become larger" and "who are the top contributors" can still be located from the default log, but all tool/skill/section details will not be repeatedly placed on the disk before each model request.

Logs go through redactor by default, so the debug UI should not assume that the complete tool input/output or provider response can be obtained.

### SQLite session DB

By default, `{home}/.pixcode/cli/db/db.sqlite` is opened read-only, and a custom `dbPath` can also be passed in through the UI/API. SQLite is used to display persistent states such as session, message, part, todo, etc.

The message/part records in the current DB are not guaranteed to carry `traceId`. The debug app can merge them into the same view when the `sessionId` is known, but it must be marked as a `session-only` source and must not be disguised as full trace evidence.

### Session event JSONL

The debug app supports reading session event JSONL files or directories explicitly passed in by the user. This source is the bypass format most suitable for visual trace, and the minimum event fields follow `docs/design/v2/logging.md`:

- `id` or `eventId`
- `sessionId`
- `turnId`
- `traceId`
- `sequenceNumber`
- `timestamp` / `occurredAt` / `recordedAt`
- `type`
- `payload`

If `model_request.payload.messages` contains system messages, the debug app can display the complete context text and infer the proportion by section. If there is only `Context built` metadata, only the section name and count can be displayed.

If only SQLite `step-finish.tokens.input` is available, the debug app may display a low-confidence fallback of `Model input (SQLite aggregation)` so developers can see provider input tokens for this turn; this fallback must not masquerade as system prompts, skills, tools, or message chunks.

### Network capture proxy

The debug server starts the local HTTP(S) MITM proxy by default. For the contract, see `docs/design/v2/network-capture-debug.md`. This data source is a real-time memory view during development and does not write to the session DB or replace runtime events. It is associated with a trace via the `x-pixcode-trace-id` header or the trace query parameter; requests without an attribution field must appear as unattributed.

## Hono API

All APIs are read-only interfaces.

### `GET /api/traces`

Query：

- `logDir?: string`
- `dbPath?: string`
- `eventPath?: string`

return:

- Available data source status, path, number of records, and warnings
- Recent trace list: user's first message summary, `traceId`, associated session, number of events, number of logs, first/last time, cache token summary

### `GET /api/traces/:traceId`

Query：

- `sessionId?: string`
- `logDir?: string`
- `dbPath?: string`
- `eventPath?: string`

return:

- Merge timeline: logs, session events, SQLite messages/parts
- Execution spans: sustainable turn, model, tool, permission, subagent and log segments, see `docs/design/v2/debug-execution-gantt.md` for the contract
- context snapshots: generated by model request or context built log
- cache reports: summarized by model complete, turn complete, assistant step-finish
- developer requests: questions that cannot be answered by the current data source and suggested new runtime events

### `GET /api/observations/events`

Query is the same as `GET /api/traces`:

- `logDir?: string`
- `dbPath?: string`
- `eventPath?: string`

Returns `text/event-stream` for UI real-time updating of trace list, trace details and Gantt chart. The event stream only sends light change notifications and does not directly send the complete timeline/context/cache payload; after receiving the `change`, the front end must re-pull the data under the current filtering conditions through the existing read-only API.

event:

- `hello`: Returns the currently observed source fingerprint and server check interval when the connection is established.
- `change`: Sent when any observation source fingerprint changes, including `revision`, `changedAt`, `changedSources[]` and complete `sources[]`.
- `source-error`: Send a structured error when checking the observation source fails. The UI should be displayed in a recoverable state and wait for the browser to automatically reconnect or the next event.

The server can use file system watcher or mtime/size fingerprint polling to implement change detection; this is a debug-only bypass capability and cannot affect the agent runtime main path. SQLite needs to observe the main DB, `-wal` and `-shm` companion files at the same time to avoid the UI not being updated in WAL mode; `-shm` is a shared memory index, and readers may also update mtime, so the change judgment only uses its existence and size as a signal, and the actual content refresh depends on the fingerprint of the main DB and `-wal`.

### `GET /api/network/status`

Returns the running status, certification path, and copyable environment variables of the debug network proxy.

### `GET /api/network/requests`

Returns recent network requests, filterable by `traceId`.

### `GET /api/network/events`

Returns a network capture's SSE live event stream for incremental UI list updates.

## UI view

- Trace selector: The filter bar only retains two selects, the first selects the item, and the second selects Trace; the Trace option must display both `traceId` and the user's first message summary.
- Realtime status: The UI is connected to `/api/observations/events` by default. The trace list, current trace detail and Gantt chart are automatically refreshed after the observation source changes; the manual refresh button is reserved as a recovery method.
- Timeline: Display turn, model, tool, permission, subagent, log and DB message/part by time. The timeline item `summary` and expandable `payload` must retain the complete content provided by the observation source without character truncation; the UI can control the layout through line wrapping, scrolling or folding, but the content cannot be replaced to omit preview.
- Gantt: Display execution segments within the same trace by lane; runtime span comes from `spans[]`, and network requests are converted to `network` lane by `NetworkRequestRecord` and merged with the same `traceId`.
- Context panel: Use a horizontal proportion bar and list to display the token and number of characters of system/skills/tools/other; the observable text can be expanded.
- Cache panel: Display cache read/write token, estimated hit rate, attributable text fragments, and unattributable reasons.
- Gaps panel: Displays the development requirements for agent runtime to facilitate the next step of supplementing observation events.
- Network page: Independently displays the proxy status, certificate location, environment variables required to start the CLI under test, and a list of real-time HTTP(S) requests; the currently selected `traceId` will highlight matching requests, and you can also filter by trace within the page. The request line uses a fixed height, and the main URL and error message are omitted in a single line to avoid the list height from jumping when real-time requests come in.

## Cache Attribution Rules

If both exist in session event:

- `model_request.payload.messages`
- Follow-up `model_complete.payload.usage.cacheReadTokens`
- or `turn_complete.payload.cacheStats.cachedMessages`

The debug app can mark the prefix of provider-visible messages as `hit` and the subsequent ones as `miss`. This is just an interpretable estimate based on runtime cache stats and does not mean that the provider returns a per-fragment hit breakdown.

If there is only SQLite `step-finish.tokens.cache` or model usage token, only the token-level hit rate can be displayed, and the lack of text-by-text cache report is explained through `limitations[]`; a fake `unknown` message segment must not be generated.

## Observation events that need to be added by agent developers

### `context_snapshot`

Output a read-only artifact or session event before each model request:

- `traceId`, `sessionId`, `turnId`, `modelRequestId`
- `sections[]`: `id`, `name`, `source`, `chars`, `tokens`, `contentHash`, `preview`, optional `artifactRef`
- `messages[]`: `role`, `chars`, `tokens`, `contentHash`, section references of provider-visible message
- `toolSchemaSetHash`

### `prompt_cache_report`

Output after model response:

- `traceId`, `sessionId`, `turnId`, `modelRequestId`
- `usage`: input/output/total/cacheRead/cacheWrite/reasoning token
- `segments[]`: `messageIndex`, `role`, `source`, `contentHash`, `tokens`, `cacheStatus` (`hit` / `miss` / `unknown`), `reason`

### `session_event_jsonl_sink`

Provide development configuration or CLI parameters and append session events to the JSONL file. This capability requires access to the existing event sink/storage port, and business modules should not be allowed to write files directly.

### `http_trace_headers`

The HTTP adapter should write the top-level trace in the current execution context to the outbound request header:

- `x-pixcode-trace-id`

This header is the main basis for debug proxy to attribute network requests. Fine-grained diagnostic information such as `sessionId`, `turnId`, `spanId`, `parentSpanId`, `modelRequestId`, etc. shall not be sent as `x-pixcode-*` HTTP headers and should be merged via runtime event/log with the same `traceId`. The adapter should not temporarily generate new traces when execution context is missing.

## Test coverage

- JSONL parser can skip bad lines and return warning.
- Trace merging can sort logs and events with the same `traceId` into a stable timeline.
- The context analyzer can infer `skills`, `tools` and `system_prompt` proportions from the complete system prompt.
- The cache analyzer can flag prefix hits when there are `cachedMessages` and report that text attribution is unavailable when there is only token usage.
- API testing uses temporary fixture files and does not rely on real user logs or DB.
- Observation events can send `change` through SSE when the JSONL/SQLite source fingerprint changes, and the front-end will automatically re-pull the data after receiving it.
- Network capture can start local HTTP proxy, desensitize sensitive headers, filter by `traceId`, and expose real-time requests through API/SSE.
