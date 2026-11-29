# CLI Agent Model API Observational Design (History V1)

> Status: Already [CLI Agent OpenTelemetry Final Structure Regulation](../cli-agent-telemetry.md) Replaced. This paper only preserves the early decision-making background and no longer serves as a basis for field, interface, privacy or report realization. The new realization has been deleted from this text Endpoint/Error Fingerprint,`cache_observation`, `had_error/recovered_after_retry` Designs such as Trace Abstracts; Do not add new queries or codes on this basis. Follow-up Agent I'm the executive chief. [CLI Agent Turn Trace Observable Design](./turn-trace-observability-v2.md). Existing `pixcode.model.call` / `pixcode.model.attempt` (a) Not abandoned; They will migrate from the current short Trace to Turn / Step / Company / Tool 's son Span.

## Conclusions

This function is designed on two layers:

1. Create Universal `TelemetryRuntime` Only for queues, batches, restricted flow alerts, Flush and Exporter life cycles; P0 Full volume is recorded, and subsequent sampling is extended from this layer.
2. Create a strong type over common running `ModelApiTelemetry` Local Call, Philippine Attempt, Provider, Model, Thought Level, Token, Cache, Retry, Fallback and error.

Do not expose any properties to the business code `track(name, properties)` Do not allow the model field to rely directly ARMS SDK.

CLI It's the authoritative producer of the model calling the facts. App is only responsible for starting. CLI Injection of time OTLP The operational environment and identity; CLI Supports reading the same configuration and auto-initiating it in the Standalone scene. App Existing RUM and CLI Add Otel with the same Aliyun account/Workspace, but not shared SDK Endpoint or `service.name`.

Do not delete existing in the short term `plan_request`,`/event/report`, SQLite Usage, UI performance and local logs. The new link will be double-written and reconciled; Long-term CLI Model API Facts becomes the only source of fact at the request level, replacing duplicates over time `plan_request` Production links.

## 2. Objectives and non-objectives

### 2.1 Objectives

- Overwrite CLI All the differentiated models inside. API Call, including main Agent In addition, Subagent, Worldchild, Company, Title, Goal Verifier, Git Commit and Tool Internal Models.
- Distinguishing a model call from the physics below it. Provider Request, Adapter Retry, Stream Restoration and Transport Fallback.
- Statistical call, physical request magnification rate, success rate, cancellation rate, Retry recovery rate, time-consuming, TTFT Token and Prompt Cache.
- Actual Provider Endpoint, after cleaning. Model ThoughtLevel.
- Record when Failed PixCode Error code, Provider Error code, HTTP Status code, desensitized error information, error phase, retryability and Provider Request ID.
- All records carried UID equipment, equipment, Session, Turn, Trade, Logical Call and Request related ID.
- App-launched And Standardone. CLI Shares the same Schema and Exporter logic.
- Telemetry cannot block or change if failed, congestion or unconfigured Agent Behavior.

### 2.2 Non-targets

- No Prompt, Message text, Tool input and output, file content, Header, Cookie, API Key or whole Provider Options.
- No, no, no. Token, no. SSE Delta or Striping Chunk.
- I'm fine. CLI Provider TTFT Replace Readerer Users Visible TTFT.
- No business transformation, purchase, feedback, etc. `/event/report` The incident moved into the chain.
- Do not write Telemetry status to transfer snapshot, relay, desktopmain or renderer store.
- Phase I does not create ARMS Relationship Table, do not create local `model_attempt_usage` Table.
- Phase I does not delete or change existing RUM I'm not sure what I'm talking about, I'm not sure what I'm talking about.

## 3. Boundary identified

| Boundary                  | Decision-making                                                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monitor abstract          | Generic Telemetry running time + model specific powerful type Schema/Recorder                                                                      |
| Model Call Classification | Use steady points `operation` Path, no separate `operation_phase`                                                                                  |
| Feature Custom Fields     | Use discriminated UNion and namespace fields, no arbitrary attribute Map                                                                           |
| Provider Endpoint         | Auto-cleaning within the client; User Unconfigured, UnUI, Unsensitized                                                                             |
| Path Purge                | Delete URL Certificates/query/fragment, replace the mailbox with a light regular, UUID, long numbers and Token/Hash styles; Templateing of albeits |
| Endpoint Cache            | Press in process `providerKind + baseURL` Memory; Not Enduring                                                                                     |
| Thought Level             | Reuse Existing Model Catalog, UI `thoughtLevel` And eventually. Provider Options Map, no alternative vendor unrelated                              |
| App ARMS                  | Same account number/Workspace, App RUM and CLI Otel Score Service Endpoint                                                                         |
| Compatibility Policy      | (b) Short-term double-writing without damage; Medium-term reconciliations; Long-term replacement duplication request-level Chain                   |
| Performance Policy        | The business line only updates small state and line; The real network is executed by the Backstage Batch Exporter                                  |
| UID/RID/SID               | Schema uses a clear name; Exporter can map to the backend as agreed `uid/rid/sid`, field level does not use vague abbreviations                    |

## 4. Current facts and reconnection

### 4.1 Current model requests main path

All production models request final concentration to AiSdk Model Adapter:

```text
Core / Tool / Sidecar
        |
        v
ModelPort.generateText / streamText
        |
        v
AiSdkModelAdapter
        |
        +--> runGenerateText
        +--> runStreamText
                 |
                 v
          Provider HTTP / SSE
```

Adapter has produced the following: `ModelNetworkStatusEvent`:

- `model_request_started`
- `model_request_completed`
- `model_request_failed`
- `model_retry_scheduled`
- `model_stream_stalled`

Events are already covered Trace/Query/Session/Turn, Request, Provider, Model, Base URL, Transport, Attempt, Duration, Usage, Failure Reason, Message and HTTP Most of the underlying facts of Stutus.

### 4.2 Current surveillance/Usage links

```text
CLI model status
  |\
  | +--> protocol live fact --> Renderer --> RUM plan_request
  |
  +----> UI retry/debug projection

CLI runtime usage
  +----> SQLite model_usage / turn_usage / tool_usage

Renderer conversation lifecycle
  +----> /event/report message_completion / agent_step / context_compaction
  +----> RUM plan_ttft / UI TTFT / UI completion / UI stall

Desktop main
  +----> RUM crash / resource / HTTP / RPC / longTask
```

### 4.3 Re-evaluation

| Mechanisms                         | New programme relationship                    | Short-term                                                           | Long-term                                                            |
| ---------------------------------- | --------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `ModelNetworkStatusEvent`          | Best Factual Source for Physics Attempt       | Reuse & Add Fields                                                   | Keep As Runtime/UI Projection and Recorder Input                     |
| `ModelStatusSink`                  | State consumption abstract                    | Rehabilitation request/global Two or two questions. Support. fan-out | Keep, or sink, into a unified Company Sink                           |
| SQLite `model_usage`               | Logical Call Token/Time-consuming local facts | Keep the table and the query unchanged                               | To consume the same Model Call Terminal Fact                         |
| RUM `plan_request`                 | Repeat high with request level Attempt        | Double for reconciliation                                            | Otel ceases or retains compatibility only after stabilization        |
| RUM `plan_ttft`                    | Reader User Visible Time                      | Hold                                                                 | Keep, no with Provider TTFT Merge                                    |
| `/event/report message_completion` | User Turn/Quality of operations               | Hold                                                                 | Hold on, pass. Session/Turn ID Association                           |
| `/event/report agent_step`         | UI/Business steps, no. Model API Request      | Hold                                                                 | Maintain; Names need to avoid in the document Model Call, confusion. |
| Desktop RUM Network monitoring     | Main/Renderer HTTP, RPC, WS                   | Hold                                                                 | Hold on. There's no substitute. CLI Semantics for subprocesses       |
| Local Log                          | Single-phone diagnosis                        | Hold                                                                 | Maintain; Allow ratio ARMS More detailed, but still dissensitized.   |

The core principle is "to consolidate de facto production without imposing all consumption ends".

## 5. State ownership

| The facts.                                    | Sources of authority                                                | Mirror/consumption end                    |
| --------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------- |
| Provider/Model/Base URL/Transport             | Model Adapter Final Parsing Results                                 | ARMS Otel, UI Security Projection, Log    |
| Physical Attempt Life Cycle                   | `runGenerateText` / `runStreamText`                                 | ModelApiTelemetry, UI retry/debug         |
| Token/Cache/Finish Reason                     | The final Usage of Adapter Normalization                            | ModelApiTelemetry, SQLite Usage           |
| Organisation                                  | Core/Tool/Sidecar Call Point                                        | ModelApiTelemetry                         |
| Compaction/Verifier Final operational results | Corresponds to the Operation Caller                                 | Operation Record, current business events |
| Thought Level Requested Value                 | Session/Model Ref/Caller Overwrite                                  | ModelApiTelemetry                         |
| Thought Level                                 | After the end of the merge Provider Options + Model Catalog Recheck | ModelApiTelemetry                         |
| UID                                           | App Host Current Outlook Identity Snapshot; Standalone is missing   | Telemetry Context                         |
| Device MID                                    | Existing `telemetry-state.json`                                     | App RUM, CLI OTel,`/event/report`         |
| Session/Turn/Trace/Query                      | CLI Runtime Trace Context                                           | All model records                         |

Renderer, Desktop Main and Relay do not re-engineer Provider Request the facts.

## 6. Records model

### 6.1 Three-tier records

```text
Model Operation
  |
  +--> Model API Call #1 (streamText)
  |      |
  |      +--> Physical Attempt #1
  |      +--> Physical Attempt #2
  |
  +--> Model API Call #2 (generateText fallback)
         |
         +--> Physical Attempt #1
```

Three-tier definition:

1. Operation: by `operation_id` and stability `operation` Path expression, such as a complete submission or Goal Verification; Achieved Model Please don't send extra Operation Span. Agent Turn The Trace phase adds fathers to the concept of a real independent life cycle, such as Company.
2. `ModelApiCallRecord`: Once `ModelPort.generateText()` or `streamText()` Call.
3. `ModelApiAttemptRecord`: One real time Provider HTTP/SSE/WebSocket Request.

Normal Agent Step Common Operation with API Call one-on-one. Compaption SSE -> HTTP Fallback is the same two under Operation API Call; Adapter inside, Retry is the same. API Call's under multiple Attempts.

### 6.2 Follow-up of Trace Borders

Agent Session Could last a long time and contain open-ended Step, Tool and Company. Put the whole... Session Making a long Trace would destabilize the Span number, memory, sampling and searching borders.

Phase 1 achieved as each `ModelApiCallRecord` A short one. Trace/Root Span, Pacific Attempt is Child Span; Pass. PixCode My own. `session_id`,`turn_id`,`operation_id` and `logical_call_id` Trans-Trace connection.

Target structure is not. Session Trace, don't stay isolated. Model Trace, it's:

```text
One Agent Turn = One Trace
Turn -> Step -> Model Call -> Physical Attempt
             -> Tool Call
Turn -> Compaction -> Model Call -> Physical Attempt
```

Sidecar, Background Subagent and WorldFlow Child still use independent Trace + Otel Link. Full paternity, life cycle and migration programmes [CLI Agent Turn Trace Observable Design](./turn-trace-observability-v2.md) Yes.

## 7. Operations Classification

### 7.1 Stable path

This section records the current V1 value that is sent out by Phaase 1. The new link must not continue to expand. `sidecar.*` (b) Old names; v2 Regulate values, compatible aliases and migration sequences [CLI Agent Turn Trace Observable Design](./turn-trace-observability-v2.md) Yes.

```text
agent.step
context.compaction
sidecar.session_title
sidecar.goal_title
sidecar.goal_verification
sidecar.git_commit_message
tool.web_search
tool.web_fetch
tool.read_session_context.extract
tool.read_session_context.synthesize
other
```

`operation_family` From the first segment of the path, the caller is not allowed to write by hand.

### 7.2 Access rules

Only a limited, stable branch with operational synonyms can access the path:

- `extract` / `synthesize` You can enter the path.
- `attempt_2`,`failed`, Model Name, Provider ID, Chunk Index cannot enter the path.
- Dynamic values must use fields.

### 7.3 Implementation Roles

`actor_kind` With Operation:

```text
main_agent
subagent
workflow_child
system
tool
```

`agent.step + actor_kind=subagent` Step, representing the normal model for Subagent, no longer using `query_source=subagent` It also expresses functions and roles.

Keep original during migration `query_source` As Trace Compatible Field, a strict Registry map `operation + actor_kind`; Unknown map as `operation=other`, cannot be directly Metrics Label.

## 8. Schema

### 8.1 Public Identity and Associated Fields

```text
schema_version
record_id
occurred_at

user_id_hash
identity_state
device_mid

session_id
parent_session_id
turn_id
trace_id
query_id
operation_id
logical_call_id
request_id
provider_request_id
tool_call_id

app_version
cli_version
deployment_environment
runtime_surface
```

Binding:

- `record_id`: Each fact is unique, used for etiquette and weight.
- `logical_call_id`: Once Model API Call.
- `request_id`\_: Only for each Physical Attempt; Adapter Retry must generate new values.
- `provider_request_id`: Provider Response Header/Body request ID, record when you exist.
- OAuth/Original Account UID No access to Record, OTLP Resource or Agent (a) The public environment of the sub-process; App Host. Injecting only. SHA-256.
- `user_id_hash` For ARMS (a) User association; Exporter also maps the existing query protocols `uid`;`identity_state=authenticated|anonymous|unavailable`.
- Standalone None PixCode This post is part of our special coverage Syria Protests 2011. UID Leave empty, do not use string `unknown` Counterfeiting the user.
- Exporter Map `uid/rid/sid = user_id_hash/request_id/session_id`; The field Schema still uses the full name.

The above-mentioned ID is only for use Trace/SLS Details, not as Metrics Label.

### 8.2 Called Sources

```text
operation
operation_family
actor_kind
agent_name
step_index
runtime_surface
```

`agent_name`,`step_index` Only Trace; `operation`,`actor_kind`,`runtime_surface` Could be used as a controlled Metrics dimension.

### 8.3 Provider With Models

```text
provider_id
provider_kind
provider_origin
provider_route
provider_endpoint_fingerprint
endpoint_sanitizer_version
model_id
model_role
```

- `provider_id`: User/system configured Provider Examples, for example: `company-prod`.
- `provider_kind` Actual Adapter/Type of agreement, for example `anthropic`,`openai-compatible`.
- `provider_id` Possible high base figure, default only for Trace; `provider_kind` For Metrics.

### 8.4 Reasoning

First edition of Schema is not on line, do not keep `thought*` / `reasoningEnabled` compatible fields. Common use of the public domain and Telemetry `reasoning`;`thinking`,`reasoning_effort`,`enable_thinking` When the original name of the supplier is only allowed to exist, Provider Adapter and Wire request.

```text
reasoning_capability = supported | unsupported | unknown
reasoning_state = enabled | disabled | unknown
reasoning_control_type = none | toggle | effort | fixed_budget | adaptive | unknown
reasoning_requested_level
reasoning_effective_level
reasoning_effective_budget_tokens
```

Meaning:

- `capability` Evidence of support for the model is available; Catalog missing cannot be written `unsupported`.
- `state`: This final Provider Requesting to actually open the Reasoning.
- `control_type`• Vendor control mechanisms; `disabled` It's state, not control mechanism.
- `requested_level`: Session/Caller requested slots.
- `effective_level`: From the end of merge Provider Options and Model Catalog rechecks the slots.
- `effective_budget_tokens`: final issued Provider fixed budget, no originals recorded Provider Options.
- Adapter has to do this first. `provider_kind` and SDK `provider_options_name` The only projector Provider Namespace, parse. `state`,`control_type`,`effective_level` and `effective_budget_tokens`. Other in Same Object Provider The namespace can only be used as an unconsumptional configuration and may not participate in the factual determination of this request.

The three fields are the subject of facts:

```text
Capability: Catalog/explicit configuration proves that the model has capabilities
state: whether the final request is actually opened
control_type: Which control method is used for the final request or model configuration
```

Therefore, when custom models are missing Catalog, they can appear `capability=unknown, state=enabled, control_type=fixed_budget`; This means that "can't prove model capability, but this request clearly carries a fixed budget" and cannot be recast as `unsupported` or `disabled`. If the model statement conflicts with the final request, the true value of both sides is also retained for surveillance purposes to detect configuration problems.

Requests:

- No, I don't. GLM `enabled`, OpenAI `high`, Anthropic `xhigh` The mandatory classification of a false supplier is irrelevant.
- Sidecar will be different when it's closed visibly, Requested and Effective.
- Unable to recheck custom Provider Record when options `unknown`, do not speculate or write `disabled`.
- Multiple Provider Only the current Adapter namespace for actual consumption is recorded when the namespace is also present and conflicting; Disable Recursive Scan All `providerOptions`.
- `false` (b) Only indicating that there is evidence of a definitive closure; The unknown cannot be forged. `false` or `0`.
- Otel, do not accept `null` Attribute; Unknown value omitted, low base figure state used visible `unknown`.
- Disable upload complete Provider Options.

### 8.5 Attempt and Transport

```text
transport
streaming
call_cause
previous_logical_call_id
attempt_number
max_attempts
attempt_cause
previous_request_id
retry_delay_ms
stream_recovery_number
stream_recovered_from_request_id
stream_output_committed
```

```text
call_cause = initial | transport_fallback | model_fallback | provider_fallback | recovery
attempt_cause = initial | retry
```

Transport/Model/Provider Fallback will create a new one in this design `ModelApiCallRecord`Pass. `previous_logical_call_id` Link to the previous Call; Adapter Internal Retry is the one that created the new Physical Attempt under the same Call, and by `previous_request_id` Association. This does not count Core Fallback and Adapter Retry as one retry.

Command etc. Feature field into namespace without contaminating public Schema:

```text
pixcode.compaction.trigger
pixcode.compaction.outer_attempt
pixcode.compaction.stream_output_committed
pixcode.compaction.fallback_eligible
```

### 8.6 Time-consuming

```text
duration_ms
time_to_first_provider_event_ms
time_to_first_content_ms
time_to_first_text_ms
stream_max_idle_ms
stream_stall_count
retry_delay_ms
```

Provider Event, content and user-visible text are three different points of time; CLI No claims. `time_to_first_text_ms` Equivalent to Renderer UI TTFT.

### 8.7 Token and Cache

```text
input_tokens
output_tokens
reasoning_tokens
cache_read_tokens
cache_write_tokens
provider_total_tokens
computed_total_tokens
cache_observation
```

```text
cache_observation = hit | hit_and_write | write | miss | unknown
```

♪ When ♪ Provider If no Usage returns or requests fail before Usage must be `unknown`# Can't be mistaken # `miss`.

### 8.8 Success, cancellation and error

```text
status
finish_reason
error_code
failure_reason
provider_error_code
http_status_code
error_message
provider_error_message
error_phase
exception_type
error_fingerprint
retryable
retry_after_ms
cancelled_by
telemetry_terminal_missing
telemetry_abandon_reason
```

```text
status = completed | error | cancelled | abandoned
error_phase = prepare | connect | response | stream | parse | postprocess
```

Binding:

- `error_code` Use PixCode `ModelErrorCode`.
- `provider_error_code` Save Provider Business code, cannot overwrite uniform error code.
- `error_message` Yes. PixCode Normalize security messages.
- `provider_error_message` Must be dissensitized and cut, maximum 1024 characters.
- Wrong message and Stack cannot be Metrics Label.
- Successfully call no collect, Stack; Error Stack only enters a detailed Trace when it is clearly opened and dissensitized.
- Cancellation is a separate column that does not include the model failure rate denominator.
- `abandoned` Only for shutdown, idle TTL or loss of observational metral due to volume protection; It's not equal to... Provider Wrong. It's gotta go. `telemetry_abandon_reason` Separate statistics.
- Call: `status=completed`, and record `had_error=true`,`recovered_after_retry=true`.
- Operation processing failed to rewrite model calls successfully: separate records `call_status` and `operation_status`.

## 9. Provider Endpoint Purge

### 9.1 Product Boundary

Endpoint Purges are purely internal:

- Do not increase the user profile.
- No increase `telemetryRouteTemplate`.
- Not exposed in settings.
- Users are not required to understand or maintain surveillance of Route.

### 9.2 The lightweight rule

```text
Original Base URL
  |
  +--> Use standard URL parser
  +--> Delete username/password
  +--> Delete query and fragment
  +--> hostname lowercase, delete default port
  +--> Perform lightweight regular replacement on path segment
          email            -> {email}
          UUID             -> {uuid}
          long number -> {id}
          long hex/hash -> {hash}
          Token style long string -> {token}
  +--> Keep the remaining stable Path
  +--> Generate origin/route/fingerprint
```

For example:

```text
https://user:pass@gateway.example.com/team-a/v1/messages?api_key=secret

provider_origin = https://gateway.example.com
provider_route  = /team-a/v1/messages
```

If... `team-a` Reservations are not compatible with the rule of sensitivity. Take low risk here, without adding complex tenant dictionary or Provider A dedicated template system.

### 9.3 Performance and Cache

The complexity of cleaning is... `O(URL length)`, the request for a model network can be ignored compared to the request, but still press Provider Configure memory:

```text
cache key = provider_kind + "\0" + raw_base_url
cache value = ProviderEndpointIdentity
cache limit = 256
```

The results are stored in Resolved Provider/Within process LRU, does not last to SQLite or configuration file. Reason: Cheap calculation, possible upgrading of rules, Base URL Possible change and durability can easily leave behind the results of old versions.

Records `endpoint_sanitizer_version`, the rules are automatically recalculated when they are upgraded.

Fingerprint based on the cleaning `origin + route` It doesn't have to be a secret. URL Do no keys, Hash.

## 10. Universal Run-time and Model-specific

### 10.1 General Layer

```ts
interface TelemetryRuntime {
  record(record: TelemetryRecord): void;
  flush(options: { timeoutMs: number }): Promise<void>;
  shutdown(options: { timeoutMs: number }): Promise<void>;
}
```

Duties:

- There's a boundary memory queue.
- Batch Export.
- Export timeout and failure isolation.
- P1 sampling strategy and P0 warning rate limits.
- Resource Attributes.
- Local Health snapshot and limited frequency warnings; Far self-telemetry Indicator retained at P1.
- Testing Memoory Sink and Production No-op Sink.

Irresponsible:

- The judgement model is wrong.
- Parsing Token/Cache.
- Identification.
- Parsing Provider Options.
- Cleans the model field field.

### 10.2 Model layers

```ts
class ModelApiTelemetryStatusSink implements ModelStatusSink {
  publish(event: ModelNetworkStatusEvent): void;
}
```

Resorder RAM to maintain a very small state until Call/Attempt Enter the unchangeable character after closing the portal. Otel Sink and map Terminal Recod to be clear start/end Timestamp's Span.

This design is avoided. Core/Adapter Holds the Otel Span object and avoids Otel Context crossing the Async Generator, Tool and Fallback contamination field codes.

### 10.3 TelemetryRecord

```ts
type TelemetryRecord = ModelApiCallRecord | ModelApiAttemptRecord | TelemetryExporterHealthRecord;
```

No, it's not. `Record<string, unknown>`.

## App Injection and Start-up of Standalone

```text
App-launched
  Host resolve config/identity
       |
       +--> spawn env / startup config
                    |
                    v
Standalone ------> async identity prepare
                    |
                    v
                  CLI Telemetry Bootstrap
                    |
                    +--> TelemetryRuntime
                    +--> ModelApiTelemetry
                    +--> OTLP Exporter
```

Starts the file identity of Standalone CLI Start I/O, does not belong to the HotSync Telemetry factory:

```text
headless / TUI / protocol async entry
  |
  +--> prepareModelTelemetryEnv()
         |
         +--> endpoint disabled/missing ----------> original env (zero file I/O)
         |
         +--> host device_mid injected ------------> original env (zero file I/O)
         |
         +--> async read telemetry-state.json
                |
                +--> existing device_mid ---------> Inject startup env
                |
                +--> async lock + atomic rename --> inject new device_mid
                |
                +--> I/O failure -----------------> identity unavailable
  |
  +--> synchronous createPixCodeApp()
         |
         +--> synchronous createModelTelemetry() (only consumes prepared env)
```

The same process shares a Promise with the simultaneous release of the same state file; Cross-process continues to be reused `telemetry-state.lock`................................................................................................. Identity I/O Failure must be sidelined, at best. `identity_state=unavailable`, the App creation or first model request cannot be blocked. Embedded and call sync directly `createPixCodeApp()` The host is responsible for the injection of identity; Official headless, TUI We're going to have to do this all the time, and we're going to do this all the time.

Configuration priority:

1. It's a visible injection. `TelemetryRuntime`/Sink for testing or embedding in the process.
2. App. Injected. OTLP Configure.
3. Standalone CLI Environmental variables/configuration.
4. No-op.

Phase 1 uses the standard Otel environment variable without adding user settings UI:

```text
OTEL_EXPORTER_OTLP_TRACES_ENDPOINT # Priority, complete /v1/traces address
OTEL_EXPORTER_OTLP_ENDPOINT # Second choice, CLI automatically appends /v1/traces
OTEL_EXPORTER_OTLP_TRACES_HEADERS # takes precedence over OTEL_EXPORTER_OTLP_HEADERS
OTEL_SERVICE_NAME #Default pixcode-cli-agent
OTEL_RESOURCE_ATTRIBUTES
PIXCODE_MODEL_TELEMETRY_ENABLED # false/0/off/disabled can force shutdown
```

Desktopmain only inside of alllist OTLP Configure orientation to host and discard externally imported UID hash, Identity State, Device MID And Runtime Surface, avoids the falsification of identity by environmental variables. Host captures immediately when initializing services OTLP Configure and From Public `process.env` Delete; Start Agent It's not like I'm going to be able to do it. CLI The same delete after the Bootstream capture. Therefore, Hyader will not enter Bash, MCP or Tool subprocess. Desktop UID Do it in Host after reading from Outlook SHA-256 Hypocrisy. It's not worth it. Agent (b) Borders; The hash remains a relevant identifier and is not anonymous. Device MID Reuse App already exists `telemetry-state.json`.

Current App built-in `PIXCODE_ARMS_RUM_ENDPOINT` Yes. `/rum/web/v2` I can't deduce. OTLP Address or reuse RUM Right of conscience. The deployment environment must provide additional targets ARMS Workspace It's... OTLP Endpoint/Header; New links are clear when missing No-op It's all right. It's all right. RUM SQLite and `/event/report` Keeps all running.

### 11.1 Desktop Formal Install Package Delivery

The official installation package cannot be started from Terminal or read from the development warehouse `.env`. Build a streaming line by injecting the default deployment value to Desktop Main through the following specific variables:

```text
PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT
PIXCODE_PACKAGED_AGENT_OTEL_HEADERS
PIXCODE_PACKAGED_AGENT_OTEL_SERVICE_NAME # Optional, default pixcode-cli-agent
```

They're only used to build Disktop Main, not directly as universal. `OTEL_*` Variable exposed to pnpm, electron-builder or other build subprocesses. Run-Map As Agent Supported standard fields:

```text
PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT     -> OTEL_EXPORTER_OTLP_ENDPOINT
PIXCODE_PACKAGED_AGENT_OTEL_HEADERS      -> OTEL_EXPORTER_OTLP_HEADERS
PIXCODE_PACKAGED_AGENT_OTEL_SERVICE_NAME -> OTEL_SERVICE_NAME
```

```text
GitLab CI variables (Header must be masked)
  |
  +--> Desktop tsup build
         |
         +--> packaged deployment defaults (Main bundle)
                |
                +--> Desktop Main
                       |
                       +-->Host (connection configuration only)
                              |
                              +-->Agent (connection configuration + trusted identity)
                                     |
                                     +--> OTLP/HTTP -> ARMS
```

Configure constraints:

- Endpoint and Headers must exist simultaneously; Configure only one build failed, and it is forbidden to release a " seemingly active, physically unfeasible " installation package.
- General Development/MR Build to Keep When Unconfigured No-op;`release/current` and Tag build completely missing configurations, preventing the formal installation of packages from returning silently No-op.
- Endpoint must be HTTP(S) URL; Published for use HTTPS.
- Packing default priority below visible run time `OTEL_*`, easy-to-transport diagnostics and isolation environment coverage.
- Build variable only allows the creation of Endpoint, Headers and Service Name, which cannot be carried UID, Device MID, Session , and so on.
- CI Header must use a list of listed files, build logs or inventories; The target release branch will be enabled to synchronize the variable with the GitLab programted lanch.
- The ingstion core of the Desktop client can eventually be extracted by the user on this machine, so it can only be low-permissible, rotated write vouchers, without querying or managing privileges. Long-term programmes should be relocated to control Collector/Gateway And short-term vouchers.
- Standalone CLI Continue read-only standards `OTEL_*`; Do not implicitly inherit the deployment default for the Desktop installation package.

Binding:

- Once. CLI Run only one Otel Exporter Owner.
- The Main of App only Endpoint/Auth/Resource Configure, Host re-injecting credible Identity; The injection results are configuration, not Electron. RUM SDK object.
- CLI Directly ARMS Otel sent, without Renderer, without passing by article Host/Main IPC.
- UID Identity is the startup of a snapshot; If the product requests no restart CLI , which supports account switching, then adds Identity Update by strict agreement, not P0 guess.
- Remote SSH/WSL/Docker (a) The configuration must be clearly and safely transmitted; It is not assumed that the local process environment automatically reaches a remote end.
- Relay/Main Not held Model Call State.

## 12. App ARMS and CLI ARMS

```text
The same Alibaba Cloud account / ARMS Workspace
  |
  +--> pixcode-desktop-rum
  |      SDK: @arms/rum-electron
  |      Endpoint: /rum/web/v2
  | Scope: crash / JS error / UI / longTask / main-renderer network
  |
  +--> pixcode-cli-agent
         SDK: minimal OpenTelemetry trace packages (Metrics is P1)
         Endpoint: OTLP
         Scope: Model API / Agent Runtime
```

Association properties shared between:

```text
device_mid
user_id_hash / uid
session_id
turn_id
app_version
cli_version
deployment_environment
runtime_surface
```

You can't. CLI Send Data to Existing RUM `/rum/web/v2` Endpoint.

## Performance, memory, CPU Review with the Internet

### 13.1 Number of heat route events

Normal successful model calls:

```text
1 ModelApiCall Terminal Record
1 ModelApiAttempt Terminal Record
0 records per chunk
```

Otel Span only exports once after local start/take. Existing `started/completed` The state still serves UI, but the new Otel doesn't convert them to separate networks, Custom Event.

Retry adds one Attempt Span at a time. `retry_scheduled`,`stream_stalled` Prioritize Attempt Span Event/, do not create Trace alone.

### 13.2 Sync CPU

Lines allow:

- Single-tone clock/wall clock reading.
- A small number of integers.
- A small object field is copied.
- Map search.
- Endpoint Identity Cache Read.
- Terminal Record goes in.

Line of operations prohibits:

- Network request.
- Documentation I/O.
- Large object JSON stringify.
- Prompt/Message/Tool Payload all over the place.
- Successfully called Stack generation.
- Every one SSE Chunk assigns Telemetry Record.

Design acceptance target:

| Item                                    | Objective         |
| --------------------------------------- | ----------------- |
| `record()` Sync time-consuming P95      | `< 0.5ms`         |
| `record()` Sync time-consuming P99      | `< 1ms`           |
| 10 calls/s Steady state CPU Incremental | `< 1%` Monochrome |
| TTFT ExtraSync Delay                    | `< 1ms`           |

These are the receiving and inspection budgets. The results of current results are shown in table 13.7.

### 13.3 Memory

A double ceiling is proposed:

```text
Completed record queue: 2000 records or 4 MiB, whichever comes first takes effect
active call/attempt state: 1000 handles
endpoint identity cache: 256 entries
```

Queue full:

```text
Discard Telemetry
Add telemetry_dropped_total
Frequency limit warn
Continue Agent business
```

The common mainstream Consumer Close to keep it in place direct-continuous Life cycle, no new abort/terminal; Recorder prevents permanent growth by phasing out the old hang Call at 30 minutes of inert clean-up and 1000 caps. Compact hide stream will still enter and close at Consumer Close.

Design acceptance target:

| Item                                        | Objective                                                        |
| ------------------------------------------- | ---------------------------------------------------------------- |
| Queue/Recorder Steady state RSS Incremental | `< 10 MiB`                                                       |
| Exporter malfunction 30 minutes             | Memory remains subject to hard ceilings                          |
| State of a successful Call                  | Do not save Prompt, Response, Header or Provider Metadata Object |

OTel SDK Its own baseline memory must be measured separately and not confused with the Queue indicator.

### Networks

Default BAT Recommendations:

```text
max_batch_size = 100 spans
flush_interval = 5s
export_timeout = 3s
shutdown_flush_timeout = 1~2s
```

It must be enabled OTLP Bulk and compressed; Ban every record once HTTP.

Design objectives:

- The successful path contains only the cursor and the short string.
- Do not send Prompt, Headers, Body, Raw Usage JSON And Raw Provider Metadata.
- It's normal once. Model API Call Uncompressed Telemetry Target `< 4 KiB`; Error/Retry Call Target `< 8 KiB`.
- Actual compression, daily call and ARMS The bill is sampled by greyscale and is not replaced by static speculation.

Capacity formula:

```text
daily_raw_bytes ~= call_count * avg_call_record_bytes
                + attempt_count * avg_attempt_record_bytes
```

Phase 1 in process `health()` Exposure, P1, send it back to independence. Metrics/Health Channel:

```text
telemetry_export_bytes_total
telemetry_export_batches_total
telemetry_export_failures_total
telemetry_dropped_total
telemetry_queue_size
```

### 13.5 Commencement and package

Current CLI/SEA No complete product directly dependent Otil SDK. This must be achieved with a visible addition of dependency, not relying on Vientest or AI SDK The transmission depends.

Recommended minimum package collection and manual Span, not enabled Node Full Volume:

- Avoidance of duplication of collection AI SDK/fetch Request.
- Avoid taking documents, DNS, HTTP Wait until you have nothing to do with Span.
- Lower CLI/SEA Package, start. CPU And memory.

Delemetry delays initialization or maintenance if not configured No-op, do not create the Batch Worker. The M. R. must report:

- `dist/pixcode.cjs` Minied changes in size.
- SEA Binary size changes.
- Standalone `pixcode --help` and the first Prompt start time-consuming change.
- Telemetry disabled/enabled It's... RSS Baseline.

Not recommended to achieve a set of non-standards to reduce the package itself OTLP Agreements; First, use the smallest official. SDK, the substitute is assessed only when the measurement proves unacceptable.

### 13.6 ARMS Fault behaviour

```text
ARMS timeout/down/rate limit
  |
  +--> At most one failed request per Flush cycle
  +-->Queue discarded after reaching the upper limit
  +-->Local frequency limit log + self-monitoring count
  +--> Agent model calls are not affected at all
```

Exporter prohibits infinity re-testing, unlimited landing, blocking process exits or dropping anomalies to a model caller. Please 1 is not here CLI Repertoire realization SDK (a) Internal re-testing; Failed batch discard, remaining queue is left until the next Flush, shutdown closes on a total timeout.

### 13.7 Phaase 1 Results

Test environment: macOS arm64, Node.js 24.14.0; Time and RSS It's a microbase. CI/Production machines need to continue to be measured in greyscale.

| Item                                                          |                                                 Actual | Conclusions                                                                                                                          |
| ------------------------------------------------------------- | -----------------------------------------------------: | ------------------------------------------------------------------------------------------------------------------------------------ |
| 10,000 full Call (starded + programmed + 2 requests) P50      |                                        `0.0022ms/call` | Lower than budget                                                                                                                    |
| Ibid. P95 / P99                                               |                                `0.0046ms` / `0.0095ms` | Less than `0.5ms` / `1ms` Budget                                                                                                     |
| Default 2,000 models Record queue RSS / heap increment        |                                  `6.20MiB` / `2.16MiB` | Less than Queue/Recorder `10MiB` Budget                                                                                              |
| Telemetry module imitation / disabled cold                    |                                   `26.6ms` / `0.089ms` | Otel has been delayed to the first real Export, not initialized with disabled heat path                                              |
| Enabled condition (identity injected)                         |                                              `0.234ms` | Only create the bounds Runtime/Recorder No network.                                                                                  |
| Starts the first creation of a Stanalone status state P50/P95 |                                  `0.286ms` / `0.354ms` | Historical synchronized baselines; Already moved to the walk-in portal, re-enact existing locks and do not overwrite business status |
| Standalone device state warm read P50/P95                     |                                  `0.014ms` / `0.017ms` | Historical synchronized baselines; It's now a step-start. I/O, not in the model thermal path                                         |
| First Otel Load + Two Span Export + Shutdown                  |                               `93.0ms`, RSS `+18.0MiB` | It happened backstage. Flush/Quit, don't enter the model TTFT                                                                        |
| 1 Call + 1 Attempt OTLP protobuf                              |                   Uncompressed `3,456B`, gzip `1,159B` | Single Call Approving `1.13KiB` Network Load                                                                                         |
| `dist/pixcode.cjs`                                            |   `19,037,591B -> 20,146,129B`,`+1,108,538B`(`+5.82%`) | Official Minimum Otel SDK It's the main increment.                                                                                   |
| darwin-arm64 SEA                                              | `181,513,504B -> 182,629,792B`,`+1,116,288B`(`+0.62%`) | SEA Overall increase controllable                                                                                                    |
| `--help` Cold Start P50(30 times)                             |                          `290.2ms -> 295.0ms`,`+4.8ms` | (b) Control noise is high and the average is not degraded; Continue with CI tracking.                                                |

10 calls/s Down, just press P95 SyncRecorder Time-Cutting `0.046ms CPU/s`, i.e., single core `0.0046%`; It's just a heat path estimate. It's not a substitute line. CPU With backstage protobuf/gzip Observation.

To control the cost of disabled, `LazyOtlpTelemetryRecordExporter` Only dynamically load Otil at the first non-empty Batch. (b) A maximum of one failed request for each five seconds Flush cycle at Exporter Down; Queue by 2,000 or 4MiB first arrived, shutdown Flush+ SDK Butdown shares a total timeout.

## 14. Code intrusive evaluation

### 14.1 Actual changes

| Layer                | Major changes                                                                                         | Invasive                                               |
| -------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `@pixcode/contracts` | Operation Registry, Typed Observation, Call/Attempt/Error Records, Sink Interface                     | Completed; Pure type/Schema, none ARMS Dependency      |
| Model Adapter        | Attempt Life Cycle, Final Provider/Endpoint/Thought/Usage Error completion                            | Medium; Focus. runner/status/options                   |
| Core Runtime         | Lord Step/Compaction/Verifier/Title Wait for the call point to fill `operation` And Operation Results | Low to medium; About ten semantic entrances.           |
| Tool Handlers        | WebSearch/WebFetch/ReadSessionContext Complementing Operation                                         | Low                                                    |
| Bootstrap            | Create TelemetryRuntime/Recorder/Composite Sink; Injection Adapter/Runtime                            | Medium                                                 |
| CLI Entry            | Standalone Configuration, Flush/Shutdown                                                              | Low to Medium                                          |
| Services Host        | App spawn configuration and identity injection                                                        | Low; P0 does not require incident-by-incident protocol |
| Desktop/UI           | (b) Double-writing to maintain the status quo; Increase Migration Flag/Reconciliation                 | Low                                                    |
| SQLite               | P0 Non-table; Access maintains current writing                                                        | Low                                                    |

### 14.2 Critical design to avoid intrusion

Phase 1 calls points only for semantics; v2 after access `actorKind` Autoinheritance by the current Spope:

```ts
model.generateText({
  ...request,
  modelCall: {
    operation: Operation.SessionTitleGeneration,
  },
});
```

Public facts are consolidated by Adapter and call points are not duplicated Provider, Endpoint, Thudt, Token, Cache, and error.

`modelCall` Yes. PixCode Internal fields, Adapter is constructing AI SDK Request must be severed and not sent Provider.

### 14.3 Phase 1 Results of the treatment of structural issues

1. `publishModelStatus()` was replaced by request/global sink Independence fan-out; Any sink error will be recorded by side, and another still receives the incident.
2. Fluid completion event completed final Usage, Finish Reason, Head Provider Event/Content/Text Stall and Outlook Committee.
3. Failed Status Event has been carried uniform `error_code`, Provider Business code/message, HTTP Status, Request ID, stage and unusual type.
4. `query_source` Through a strict Registry map; Unknown value only enters `other`.
5. Tool Internal Model Call Overrided ARMS Call/Attempt; The long-term unification of SQLite logical usage is still left in Phase 3.
6. Title/Git Commission Visible Tags; Other Call Repetition Final Provider Options + Model Catalog.
7. Adapter Retry uses multiple Request IDs; Company Transport Fallback `previous_logical_call_id` (a) Linkages;-...and it's for Stream Recovery. `stream_recovered_from_request_id`, restore the serial number and the same Session/Turn Association.

### 14.4 Achieved without recommendation

- Each Call Site handwritten `arms.sendCustom()`.
- Put the whole Telemetry Event through. Renderer/Main IPC Send again.
- Let SQLite Row act directly as Otel Schema.
- Jean. Model Adapter relies on Electron, ARMS RUM Or Host Service.
- Use Any `metadata: Record<string, unknown>` Loads all Telemetry custom fields.
- In Business Path `await` Real Export.

## 15. Metrics and the statistical calibration

### 15.1 Base count

```text
model_api_calls_total
model_api_attempts_total
model_api_errors_total
model_api_cancellations_total
model_api_retries_total
model_api_retry_recovered_total
model_api_fallbacks_total
model_api_tokens_total
model_api_cache_read_tokens_total
model_api_cache_write_tokens_total
```

### 15.2 Formula

```text
Logical Call success rate = completed / (completed + error)

Attempt success rate = completed attempts / (completed attempts + failed attempts)

Physical request amplification = physical attempts / model API calls

Retry recovery rate = completed-after-retry / retrieved calls

Cache Call hit rate = hit calls / cache-observable calls

Cache Token hit rate = sum(cache_read_tokens) / sum(input_tokens)
```

Could not close temporary folder:%s

### 15.3 Metrics Label

Allow:

```text
operation
operation_family
actor_kind
provider_kind
transport
status
error_code
runtime_surface
deployment_environment
```

Default does not allow:

```text
user_id_hash / uid
device_mid
session_id
turn_id
trace_id
logical_call_id
request_id
provider_request_id
provider_id
agent_name
error_message
provider_route
```

`model_id` Access to Metrics is only possible after the known white list/base budget of the model; Or it's just for use. Trace/SLS query.

## 16. ARMS Data Organisation

No, I don't. `step/compact/title/tool` Creates a stand-alone table. Use an Otel Service:

```text
service.name = pixcode-cli-agent
span.name = pixcode.model.call
span.name = pixcode.model.attempt
span.name = pixcode.model.operation
```

Pass. `operation`,`actor_kind`,`transport` \* Reissued for technical reasons. Trace Data By ARMS (b) Host storage; If long-term width or fixed offline analysis is required in the future, then pass SLS Scheduled SQL Generate derivative Logstore, not as a P0 prefix.

## 17. Dashboard and the police

### 17.1 Dashboard

1. Overview: Call/Attempt Volume, Logical/Attempt Success rate, P50/P95/P99, TTFT, Token.
2. Provider/Model: Provider Kind, Provider ID, Model, Thought Level.
3. Compaction: SSE Success. HTTP Fallback, Outer Retry, Operation Commit.
4. Retry/Error: Unified error code, Provider Error code, HTTP Status, Retry recovery rate.
5. Cache: Call hit, Token hit, Cache Write.
6. Surface: Desktop, Standalone, Remote, Automation.
7. Telemetry Health: Queue, Drop, Export Failure, Export Bytes.

### 17.2 Police

- The alarm must be accompanied by a minimum sample amount to avoid underreporting.
- Success rate, P95@Ambassador: #Feb14: #Feb14 #Feb14 #Feb14 #Feb14 #Feb14
- Exporter's failure is only a police surveillance link, not a trigger. Agent Failure.
- First phase of baseline collection, not head-to-head identification when data are not available SLO.

## 18. Sampling and costs

P0:

- Logical Call Terminal, Error, Cancel, Retry, Fallback 100%.
- Attempt Terminal 100% for establishing a real baseline and matching `plan_request` Reconciliation.
- No report, Chunk.

When the baseline is stabilized:

- Exact Calls/Errors/Duration/Token Use non-sampling Metrics or complete Terminal Facts.
- Detailed success Trace can be sampled.
- Error/Cancel/Retry/Fallback Trace continues to be 100%.
- The exact success rate cannot be calculated directly with sampled track.

## 19. Migration routes

### Phase 0: Spec and Compact (completed)

- Freezing of the budget for Operation Registry, Schema, Privacy and Performance.
- Add Golden Schema/Privacy Tests.

### Phase 1: Side access (code completed, to be completed) ARMS Grayscale)

- Add Telemetry Runtime and ModelApiTelemetry.
- From Existing Model Status/Usage By-pass collection.
- Hold RUM `plan_request`, SQLite,`/event/report` No change.
- ARMS Otel uses independent Service.

### Chase 2: Double-Book Reconciliation

Comparison:

- Started/Terminal/Attempt Number.
- Provider/Model/Transport.
- Completed/Error/Cancelled.
- Duration/TTFT.
- Token/Cache.
- Retry/Fallback.

Press 1% - > 10% - > 100% greyscale, watch Exporter Drop, CPU, RSS, networks and bills.

### Phase 3: Unified de facto production

- SQLite `model_usage` Change from unified Model Call Terminal Fact Drive.
- RUM `plan_request` Change to compatibility with Exporter, or stop reporting.
- UI retry/debug Continue to consume safe projection, not dependent. ARMS.

### Phase 4: Remove duplicate links

- Reconciling and confirming that the old panels are moving, stop the Renderer re-production. `plan_request`.
- Reservations `plan_ttft` UI Perf, Operations `/event/report` and local logs.
- Evaluation Tool/RPC whether or not to re-utilise the generic Telemetry Runtime in certain fields, but not to impose sharing Model Schema.

## 20. Matrix of failures and downscaling

| scene                            | Agent Behaviour  | Telemetry Behaviour                                                              |
| -------------------------------- | ---------------- | -------------------------------------------------------------------------------- |
| Unconfigured OTLP                | Normal           | No-op; SQLite Hold                                                               |
| ARMS Network timeout             | Normal           | Up to one failed request per Flush cycle, failed batches                         |
| Queue full                       | Normal           | Drop old/ new records and follow the strategy of achieving them, add DropCounter |
| Endpoint Cleaning Failed         | Normal           | Reservations Provider Kind/ID Endpoint field missing                             |
| Thought countercheck failed      | Normal           | Effective=`unknown`                                                              |
| Provider Usage Missing           | Normal           | Token is missing, Cache =`unknown`                                               |
| UID Missing                      | Normal           | Identity=`anonymous/unavailable`                                                 |
| Span/Record Failed to close      | Normal           | Limited frequency local log, not thrown to caller                                |
| CLI Abnormal exit                | Process exit     | Just do the line, Flush, and don't stop the exit.                                |
| Remote Cannot get OTLP Configure | Far Agent Normal | No-op/Local Usage, not return Main e-mail                                        |

Phase 1 No new ARMS "Table"`pixcode.model.call` and `pixcode.model.attempt` It's the same. `service.name=pixcode-cli-agent` Span, traffic, success rate, time-consuming fraction, Token/Cache Aggregation from the Span Properties. Only when a fixed width is required SLS Side creation derivatives Logstore/Time SQL No change. CLI Schema.

## 21. Dimensions and cutters

### 21.1 Main areas

| Area                       | Inclusion                | Reason                                                                                                                     |
| -------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Model/Provider Runtime     | Yes.                     | Factual sources of models, Thudt, Transport, Retry                                                                         |
| Monitoring/Telemetry/Usage | Yes.                     | ARMS, SQLite, RUM,`/report` the boundary between                                                                           |
| Architecture/Process       | Yes.                     | App. Injecting, CLI Self-initiation, Remote Boundary                                                                       |
| Persistence                | Representative Overwrite | P0 No table changes, only verify existing SQLite does not return                                                           |
| Conversation/UI            | Representative Overwrite | Only verify that the security projection and existing events are not destroyed, and do not create a full state combination |

### 21.2 Critical dimensions

| Dimensions      | Value                                                    |
| --------------- | -------------------------------------------------------- |
| Operation       | `agent.*` / `context.*` / `sidecar.*` / `tool.*`         |
| Actor           | main / subagent / workflow / system / tool               |
| Transport       | HTTP / SSE / WebSocket                                   |
| Outcome         | completed / error / cancelled                            |
| Attempt         | initial / retry / recovery / fallback                    |
| Cache           | hit / write / miss / unknown                             |
| Thought         | disabled / toggle / effort / budget / adaptive / unknown |
| Surface         | Desktop / Standalone / Remote / Automation               |
| Telemetry State | enabled / disabled / exporter down / queue full          |

### 21.3 Croping principle

- Do not do Operation x All Provider x All Model Cartesian; Press Provider The protocol group and Thought control type is selected to represent.
- Don't do everything Session/Turn ID value combinations; Only verify existence, association and high base figures do not enter Metrics.
- No list by Streeting Chunk; It only covers the first content, Stall, the natural end, the pre-facing failure and the post-submission failure.
- UI `desktop-continuous` and `web-remote-replayable` No real web text messages are shared; CLI Self-model requests facts independent of UI replay.
- Endpoint Path only covers clearly sensitive models and general stability Path, without creating complex tenant templates matrix.

## 22. Validation list

### 22.1 Module testing

- Images of Operation Registry and Query Source.
- Endpoint Cleaning: userinfo/query/fragment Mailboxes, UUID, Long Numbers, Hash, Normal Path Reservations.
- Endpoint Cache hit, cap and version.
- Requested/Effective Thought: OpenAI, OpenAI-compatible, Anthropic Fixed/Adaptive, GLM Toggle, DeepSeek/Kimi, Sidecar Disabled.
- Error Code, Provider Code, HTTP Status, Message dissensitization and cut.
- Cache `hit/write/miss/unknown`.
- Metrics Label Allowlist.
- Queue ceiling, Drop, limited frequency log, Flush Timeout.

### 22.2 Adapter Test

- Generate Success/Error/Cancel/Retry.
- Stream Success, TTFT, Usage, Stall, Consumer Close.
- Each Physical Attempt uses the new ReQuest ID.
- Request Sink and Global Telemetry Sink received the incident simultaneously and without repeating it.
- Exporter failure does not affect the results of the model.

### 22.3 Operation Test

- Main/Subagent/Workflow Child uses the same `agent.step` Actor's different.
- Compaction SSE Success.
- After failure before the first contents HTTP Fallback.
- Command has failed and is not Fallback.
- The Goal Verifier model failed and Fail-open The results are separated.
- Title/Git Commission Thought Disabled.
- WebSearch/WebFetch/ReadSessionContext Generate All Call/Attempt Facts.

### 22.4 Integrated testing

- Fake OTLP Collator receives bulk Span.
- App Injection with Standalone Initialization can only enable one Exporter.
- Disabled does not carry Worker, does not send a network.
- ARMS When Down, Timeout, 429, Queue Full Agent Normal completion.
- App RUM `plan_request` Double-written reconciliation with Otel.
- SQLite Usage does not return.
- Local/SSH/WSL/Docker - The configuration and identity boundary.
- Windows/macOS/Linux It's... URL, Shutdown, Signal acts.
- Desktop Agent It has to be there. `apps/pixcode-cli/packages/telemetry/dist` ♪ in a clean environment ♪ `prepare:desktop-runtime`; Normal pnpm Build and `bootstrap:with-remote` Run straight tsc build must be shared `scripts/build-desktop-agent-cli.mjs` The same one. `cliWorkspaceBuilds` Reliance on list, keep order `@pixcode/contracts -> @pixcode/telemetry -> @pixcode/bootstrap`. It is prohibited to rely on the development machine residual dist.

### 22.5 Performance test

- 10 calls/s Successful Path CPU/RSS.
- High Retry/Error Storm.
- Thirty Minute Exporter Down.
- 1000 active/ hanging Handle cleanup.
- CLI disabled/enabled Starts time-consuming and packaged.
- Real. OTLP Batch size, compression rate and daily flow estimation.

### 22.6 Phace 1 Local validation results

2026-07-22 Usage Node.js 24.14.0 Validation:

- `@pixcode/telemetry`:6 files / 21 tests passed, including Call/Attempt Father and son, Span, real local, Fake. OTLP Collctor, gzip protobuf, queue, lock, error dissensitization and Endpoint cleaning.
- `@pixcode/adapters`:55 files / 775 testes passed, 2 Skipped; Organisation Provider Thoughtmap, request/global sink fan-out returns with a full runner.
- `@pixcode/contracts`:22 files / 179 testes; Operation Registry and Schema tests passed.
- Core, this is relevant. Compaction/Streaming:2 files / 104 tests passed.
- Bootstrap Workflow/Model Catalog: 3 files / 10 tests pass.
- Shared/Services/Desktop Configure injections: 3 files / 29 tests passed.
- Root repository `pnpm typecheck` Adopted;`pnpm lint` #Gaza pic.twitter.twitter.com/en/m2XXXXXXXXX — #Jan25 (@salf_sal) November 9, 2014
- CLI CJS and darwin-arm64 SEA Build/start smoke test through.

Core is still in full 8 unconnected warehouse baseline failures with hard-coded external home path, existing I/O/Modular Line Number of Boundaries, Subagent/WebFetch/Workflow (a) The assertions and three permanence/temporal assertions; The relevant targeted examples have been adopted.

## 23. Accepted Cases

| Case ID       | Setup                                 | Action                                         | Assertions                                                                                                           | Evidence                           |
| ------------- | ------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| MODEL-OBS-001 | Standalone, OTLP enabled              | Main Agent Finish a model call                 | 1 Call + 1 Attempt; Provider/Model/Thought/Token/ID Full                                                             | Fake Collector + Memory Sink       |
| MODEL-OBS-002 | Adapter Retry once                    | First, 429, second success.                    | Logical completed; Attempt error+success; recovered=true                                                             | Span + Error Fields                |
| MODEL-OBS-003 | Compaction SSE Failed                 | Failed before first contents and HTTP Fallback | And Operation next two Calls; Final Operation                                                                        | Span + Runtime Event               |
| MODEL-OBS-004 | Stream already has content            | Mid-link failed                                | `stream_output_committed=true`, no error replay                                                                      | Span + Provider Fixture            |
| MODEL-OBS-005 | Goal Verifier                         | Model failed and Fail-open                     | Call error; Operation fail_open                                                                                      | Span + Runtime Result              |
| MODEL-OBS-006 | Sidecar Title                         | Session Thought=high                           | Requested=high, Effective=disabled                                                                                   | Span + Final Provider Options      |
| MODEL-OBS-007 | Exporter Down                         | Model returns normal                           | Business success, Queue has boundaries, Exporter Fairure growth                                                      | Result + Health Metrics            |
| MODEL-OBS-008 | App-launched                          | Host Injection Configuration and Identity      | CLI Otel enters into force, RUM Still working, Exporter                                                              | Process Env + Collector + RUM Ring |
| MODEL-OBS-009 | Standalone no account number          | Launch Model Call                              | UID Empty, Identity anonymous, Device MID Existence                                                                  | Span                               |
| MODEL-OBS-010 | Sensitivity Base URL                  | URL Ham userinfo/query/email/hash              | ARMS Only the cleaning. origin/route No secrets.                                                                     | Privacy Test                       |
| MODEL-OBS-011 | WebFetch/ReadSessionContext           | Tool Internal Call Model                       | Operation path is correct and clear, Call                                                                            | Span + Tool Result                 |
| MODEL-OBS-012 | Queue Full                            | Continuous Production                          | Agent Unblocked, DropCounter growth, RAM                                                                             | Benchmark + Health Metrics         |
| MODEL-OBS-013 | App and OTLP Yes, yes, yes, yes, yes. | Host Preheat Call `workspace/readState`        | state-only (a) Adapter accepts telemetry sink injection and does not create model requests; Workspace returns normal | Protocol Test + Desktop Runtime    |
| MODEL-OBS-014 | Clean checkout, clearmatry dist       | Build Desktop Agent runtime                    | Both construction models produce telemetry and compile Bootstream; Desktop bundle successfully generated             | Script Contract + Clean Build      |

## 24. Outstanding items

| Item                                 | Default Decision-Making                                                       | Pre-implementation actions                                                                                               |
| ------------------------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `rid` Accurate definition of backend | Press Physical `request_id` Map                                               | and ARMS/(b) Confirmation by the head of the silo field; If it's true Run/Resource ID, change to a clear Canonical field |
| Original UID Whether to enter ARMS   | Decided: never enter; Upload only SHA-256 `user_id_hash/uid`                  | If we want to change the future, we have to re-examine the privacy.                                                      |
| OTel Metrics Endpoint                | Phase 1 with full Terrial Span in ARMS Aggregation; Independent Metrics is P1 | In the target. ARMS Workspace Authentication OTLP Metrics/Prometheus Access and Permissions                              |
| `plan_request` Compatibility period  | Discontinuation after a full greyscale/reconciled cycle                       | Confirm old Dashboard Owner and migration completion standards                                                           |
| OTel SDK Package budget              | Scheduled: CJS `+5.82%`, darwin-arm64 SEA `+0.62%`                            | Keep the greyscale under observation for startup/RSS, optimized if necessary                                             |

## 25. Indexing of portals

- Telemetry Contract:`apps/pixcode-cli/packages/contracts/src/telemetry/index.ts`
- Runtime/Recorder:`apps/pixcode-cli/packages/telemetry/src/runtime.ts`,`model-api-recorder.ts`
- OTLP Bootstrap/Exporter:`apps/pixcode-cli/packages/telemetry/src/bootstrap.ts`,`lazy-otlp-exporter.ts`,`otlp-exporter.ts`
- Endpoint Cleaning: `apps/pixcode-cli/packages/telemetry/src/provider-endpoint.ts`
- Model Adapter:`apps/pixcode-cli/packages/adapters/src/model/runner.ts`
- Attempt Status:`apps/pixcode-cli/packages/adapters/src/model/runner-status.ts`
- Generate:`apps/pixcode-cli/packages/adapters/src/model/runner-generate.ts`
- Stream:`apps/pixcode-cli/packages/adapters/src/model/runner-stream.ts`
- Failure Classifier:`apps/pixcode-cli/packages/adapters/src/model/failure-classifier.ts`
- Thought Catalog:`apps/pixcode-cli/packages/contracts/src/model/catalog.ts`
- Thought Policies:`apps/pixcode-cli/packages/adapters/src/model/reasoning-policy.ts`
- Runtime Thought Mapping:`apps/pixcode-cli/packages/adapters/src/model/runtime-thought-level.ts`(Bootstrap reservations) re-export)
- App/Standalone Bootstrap:`apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts`
- Local Usage:`apps/pixcode-cli/packages/core/src/runtime/methods/usage-observability.ts`
- SQLite Usage:`apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/usage.ts`
- App ARMS:`packages/desktop/src/main/appARMSBootstrap.ts`
- RUM Plan Usage:`packages/ui/src/lib/planUsageArmsTelemetry.ts`
- Host Spawn:`packages/services/src/pixcode-agent/pixcodeAgentProcessManager.ts`
- Host OTLP Identity injection: `packages/services/src/pixcode-agent/agentTelemetryEnv.ts`
- Business Telemetry:`packages/services/src/telemetry/telemetryCore.ts`

## 26. Associated documents

- [Performance Embedded Event Dictionary](../../monitoring/performance-telemetry-catalog.md)
- [Performance monitoring](../../monitoring/performance-monitoring.md)
- [Plan Usage ARMS Custom Event](../../monitoring/plan-usage-arms-telemetry.md)
- [ARMS Electron Monitor](../../monitoring/arms-browser-monitoring.md)
- [V4 Compatibility norms for dialogue sites](../../monitoring/conversation-telemetry-v4.md)
- [CLI Usage Observability](../../../apps/pixcode-cli/docs/design/v2/usage-observability.md)
- [Model realization design](../../../apps/pixcode-cli/docs/design/v2/model/README.md)
- [ARMS OpenTelemetry Node.js Access](https://help.aliyun.com/zh/opentelemetry/user-guide/use-managed-service-for-opentelemetry-to-submit-the-trace-data-of-a-node-js-application)
- [ARMS Observable data storage](https://help.aliyun.com/zh/opentelemetry/developer-reference/arms-observable-data-storage-overview)
