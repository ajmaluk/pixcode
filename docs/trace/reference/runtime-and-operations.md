# Runtme, Privacy, Performance and ARMS References

> This text definition CLI Agent Telemetry Runtime's life cycle, transmission, privacy, performance, testing and ARMS Portrait constraints. See overall design and access. [CLI Agent Telemetry Design and Development Code](../cli-agent-telemetry.md); Field definitions are available at: [Schema Dictionary](./schema-reference.md).

## 1. Process level Runtime

### 1.1 Unique Owner

Every one CLI There's only one process. `AgentTelemetryRuntimeOwner`:

```text
AgentTelemetryRuntimeOwner
|
+-- AsyncLocalStorageContextManager
+-- BasicTracerProvider
|   +-- ParentBasedSampler(TraceIdRatioBasedSampler=10%)
|   +-- BatchSpanProcessor
|   `-- OTLPTraceExporter
+-- MeterProvider
|   +-- PeriodicMetricReader
|   `-- OTLPMetricExporter
+-- AgentExecutionTelemetryRuntime
+-- ModelApiTelemetryStatusSink
`-- many lightweight Writers shared by Sessions
```

Session I'll borrow it from Owner. `agentExecution/modelExecution/statusSink`, do not create independence Provider, Exporter, Queue or Timer. Session On close:

```text
abandonSession(sessionId)
    +-- The Session is not ended Writer -> abandoned(session_shutdown)
    `-- Clean up the Model Status Sink index

flush(timeout=1.5s)
    `-- Do your best to refresh the share Owner without closing it
```

Only the outermost process entrance is in place. CLI/TUI/Protocol Agent Call on exit `shutdown()`. Sutdown stop the status log, then close the remaining Writer to `abandoned(process_shutdown)`, and then the boundary closes Trace and Metric Provider.

### 1.2 Injection and self-initiation

Both portals end up using the same Owner contract:

```text
Desktop/Host
    `--Inject OTLP configuration, version, runtime, installation ID, identity update

Standalone CLI
    `-- Read the same OTLP configuration from the controlled environment

                    v
prepareModelTelemetryEnv() asynchronous preparation
                    v
createOwnedAgentTelemetryRuntime()
```

`createModelTelemetry({ owner })` The visible Owner takes precedence over the planned Owner; Endpoint configuration does not override the caller injection instance. One. Session It can only be borrowed and cannot replace process level Owner.

Common configuration:

```text
OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
OTEL_EXPORTER_OTLP_ENDPOINT
OTEL_EXPORTER_OTLP_TRACES_HEADERS
OTEL_EXPORTER_OTLP_HEADERS
OTEL_EXPORTER_OTLP_METRICS_ENDPOINT
OTEL_EXPORTER_OTLP_METRICS_HEADERS
OTEL_SERVICE_NAME
PIXCODE_MODEL_TELEMETRY_ENABLED
PIXCODE_TELEMETRY_DEVICE_MID
PIXCODE_TELEMETRY_USER_SUBJECT_ID
PIXCODE_TELEMETRY_IDENTITY_STATE
PIXCODE_TELEMETRY_RUNTIME_SURFACE
PIXCODE_TELEMETRY_RUNTIME_DISTRIBUTION
PIXCODE_APP_VERSION
PIXCODE_BUILD_COMMIT_ID
```

If only public `OTEL_EXPORTER_OTLP_ENDPOINT`, Trace autoadd `/v1/traces`, Metric AutoAdd `/v1/metrics`. If only ARMS Trace. URL, currently achieves permission for Metric to continue with the same URL'Cause ARMS Custom OTLP HTTP Access points support three types of signal shared addresses.

Header is a running-time Secret, only entering the Exporter configuration, not entering the Resources, Span, Metric or log.

### 1.3 Disabled Path

No legal trace Endpoint, or `PIXCODE_MODEL_TELEMETRY_ENABLED` Yes. `0/false/off/disabled` \_Other Organiser

- No dynamic effect Otel SDK/Exporter;
- Do Not Create Provider, queue, Timer, or web request;
- Return share No-op Writer;
- No-op `run()` Direct and only one business recall;
- `--help`, version queries and none Agent Work path not assumed SDK Initialization costs.

### 1.4 Installation of IDs and ID updates

Stadalone Installed ID save on:

```text
$PIXCODE_HOME/v2/telemetry-state.json
or ~/.pixcode/v2/telemetry-state.json
```

Create a different file to use I/O, temporary file atoms Rename, cross process lock and 5 minutes Stale Lock recovery. Another active process is being updated without waiting, and this time an anonymous link can be omitted; No reading or writing failure is blocked. CLI.

I. D. can be accessed at login, logout and account switching. `updateIdentity()` Update. Every new Turn Read the current snapshot once at creation; Span, which already exists, does not write back, ensures internal identity stability at one time.

## 2. Context, Toptop and Multi-Performance

### 2.1 Context within the process

`BaseSpanWriter.run()` Use Otel `context.with()` Activate the current Span:

```text
parent.run(async () => {
    child = startChild() // Automatically find Parent from active context
    return child.run(...)
})
```

Runtme does not maintain the second set of "Current Span" AsyncLocalStorage. Private `ActiveWriterContext` Places in the same Context as Otel Span, which contains the control snapshot, Parent Writer and Tool Call ID.

### 2.2 Causation Mode

`AgentTurnTraceStart` Support for:

```text
causationMode=child
    Rebuild Parent Context from saved SpanContext
    Child shares traceId with Parent

causationMode=linked_root (default)
    Create new Trace from ROOT_CONTEXT
    Link to saved SpanContext
```

`DetachedOperationTraceStart` Based on `executionKind` Decision: Foreground uses Child; Queued and Background uses Root + Link. Recover Link `resumed_from`, other independent operations `triggered_by`.

A visible Causation must rebuild `ROOT_CONTEXT` On a basis, no temporary Baggage, Active Span or private Writer State may be inherited from the implementation phase.

### 2.3 Subagent and WorkFlow

```text
Frontend Subagent (parent Tool await)
parent tool
    `-- child agent_turn
          `-- child's own step/call/attempt/tool

Backend Subagent
parent tool --Link(spawned_by)--> child agent_turn root

Workflow / Script Workflow Child
trigger --Link(spawned_by)--> child agent_turn root
```

Child Runtme receives the same `AgentExecutionTelemetryPort` And captures Causation, so all the internal Step, Tool, Call, Attempt will divide Span, instead of leaving only a Subagent black box.

Actor Kind from `SessionTaskType` Normalization:

```text
subagent_child                         -> subagent
workflow_child / nested_workflow_child -> workflow_child
Others -> main
```

### 2.4 Turn External Operations

`detached_operation` Overwrite Title, Goal, Project Memoory, Workspace Text Generation and Other Turn Outside work. If these operations call the model, they have to be there. `scope.run()` in implementation of Model Call automatically becomes Child.

Project Memoory Recall captures Causation during dispatch/pre-harvest; Dream, Extraction, Title. Complete Operation [Schema Dictionary](./schema-reference.md#101-operation).

### 2.5 Multi-end Live Fact

```text
desktop-continuous real execution --------------------> Create Span
web-remote-replayable triggers shared host real execution ---> creates the same CLI Span
snapshot / hydration / UI replay --------------> Do not create Span
```

Trace Records Agent Runtime's real execution, doesn't record Renderer playback. Cell phone. `/remote` Use shared-host When attachment, the data is still valid CLI Post from Runtme; Could not supplement the report in Relay, Main or restore UI, otherwise the count will be repeated.

Current `AgentTelemetryCausation` Yes. CLI Internal strict type, not equal to price Desktop/RUM Present. Agent Complete W3C Trans-process communication. We have to change it when we get through. `@pixcode/protocol` Tight Schema and extra-top tests.

## 3. Writer and the Guarantee of Last Instance

### 3.1 Direct Setter Model

Writer does not use run-time Schema Registry, nor does it require operations to re-assemble the results as Telemetry DTO:

```text
business fact occurs
    -> Specific Writer Setter
         +-- Normalization/Desensitization
         +-- Write Canonical pixcode.*
         +-- Write Event if necessary
         +-- Remember Metric when necessary
         `-- Project Compatibility Alias ​​if necessary
```

Contractors provide an interface for the compilation period; Runtime's Visible Key allows realization and query to be visible; Schema Dictionary Explanatory Code cannot express semantics.

### 3.2 `run()` It's... exactly-once Behaviour

`run<T>(() => T): T` Supporting Synchronization and Promise:

```text
Enter context.with
    |
    +-- Business synchronization error
    | -> finishUnhandled if not finalized -> re-throw the original error
    |
    +-- Return Promise
    | +-- resolve: no explicit final state -> abandoned(missing_terminal)
    | `-- reject: unfinished state -> finishUnhandled -> reject again
    |
    `-- Return a normal value
           -> Unexplicit final state -> abandoned(missing_terminal)
```

Context Manager should not theoretically be mistaken for the back-to-back business, but Runtime still defends three situations:

1. Failed before activation: Recording Warning, one time outside Context;
2. Business failure after return: business return without rerun;
3. Business failure itself: Span throws it out after closing.

Internal `entered/businessReturned/businessValue/businessError` The lock ensures that business calls are not executed twice because of Telemetry's anomaly.

### 3.3 Terminal Latch

LATCH:

```text
claimTerminal()
    First ended=true
    Then write outcome / status / metric / span.end()
```

Even... SDK, Adapter, Metric or `span.end()` Throwing the wrong, Latch won't reopen. Next final call is No-op. Session/Process Only the first final operation takes effect when recovery occurs in conjunction with normal finality.

### 3.4 Error recognition

The same Error object and its maximum of 8 layers `cause` Chain use `WeakSet` Recognition:

```text
ProviderError is logged for the first time in model_attempt.
    -> AdapterError(cause=ProviderError) bubbles up to model_call
         -> call record failed/category/stage, no longer copy the text
             -> step/turn the same way
```

(a) The original object is not permanently held; WeakSet does not extend the life cycle. When non-object error cannot be claimed, the currently currently Span is making a controlled conversion. The guarantee relies on the upper level to continue transmitting the same Error or `cause` Chains; If a Producer recreates an Error object without causality for each layer, Runtime cannot identify them as the same source, so Producer forbids doing so.

## 4. Model Status to Trace

Model API The cover layer provides the truth of the request through unification of the Status Event. `ModelApiTelemetryStatusSink` Management:

```text
logical_call_started
    -> startCall(logicalCallId, operation, requested target)

attempt_started
    -> call.startAttempt(requestId, actual target, transport, cause)

headers / stream / usage / error status
    -> Specific Setter / marker of attempt

attempt_terminal
    -> attempt.finish*

logical_call_terminal
    -> call.finish*
```

It maintains a maximum of 1,000 active ones. Model Call.(b) Inert clearance of the state event entrance at most once per minute; 30 minutes inactive Call and Attempt to `missing_terminal` Shut up. Here. TTL Status index only, not universal Span TTL; Legitimate Long Turn/Command It's not going to end automatically because it lasts for a long time.

The model entrance. `operation` Priority is given to call points for visibility; Old `querySource` Only as compatible maps. Unknown Query Source Back to `tool_internal_model_call`, does not generate free text.

## 5. Compatibility Adapter

Adapter accepts only the facts that have been consolidated and cleansed:

```text
Provider Adapter / Writer Setter
        |
        +-- Canonical pixcode.*
        |
        `-- compatibility-adapters.ts
              +-- gen_ai.*
              +-- http.response.*
              +-- server.*
              +-- process.*
              `-- error.*
```

Unsure business call points GenAI or ARMS field. Modify the Adapter and exactmating test when the external agreement changes; Canonical still maintains its internal semantic integrity. Canonical could not be rebuilt from compatible fields in reverse, as conversion could lose information.

## 6. Privacy and dissensitisation

### 6.1 Data disaggregation

| Category                 | Examples                                           | Policy                                                           |
| ------------------------ | -------------------------------------------------- | ---------------------------------------------------------------- |
| Low-risk running facts   | Outcome, Token, HTTP Status, Provider Kind         | Recorded after restricted by type/base                           |
| Fake Name Linking Marker | Installation, User Subject, Session, Turn, Request | Access only to Trace, subject to access and retention strategies |
| Controlled Free Text     | Model, Provider Error, Safe Name                   | Cleaning, cutting, testing.                                      |
| High privacy content     | Prompt, text, documents, orders, Header, Body      | Prohibition of collection                                        |

The installation of ID is a random, persistent product pseudonym; No, it's not. MAC Hard drive serial numbers, etc. User Subject ID is not present at this time CLI Also Hash, Host must provide only a stable subject ID that allows access to Telemetry. Both can be used for related user behaviour, not to be called anonymous data.

### 6.2 Provider Endpoint

Enter Base URL After:

```text
length > 4096 -> omitted
Non-http/https or URL parsing failed -> omitted
username/password -> delete
query/fragment -> delete
hostname -> lowercase
Default 80/443 port -> normalized deletion
path segment is email/uuid/long number/long hex/token -> placeholder
Normal segment -> up to 128 characters
route -> up to 1024 characters
```

Output:

```text
provider_origin = scheme://host[:port]
provider_route  = sanitized pathname
```

Users are not required to configure the security template. `ProviderEndpointIdentityCache` Press `(providerKind, baseURL)` Caches up to 256, avoiding repetition of each request URL Parsing and regular cleaning.

### 6.3 Error Message

Error handles compliance with the following: "At best keep the original diagnostic information but remove the high-risk elements":

1. Enter to intercept to 4096 characters and limit malice Provider Message. CPU/(b) Memory costs;
2. URL Remove Query/Evidence and cleansing of dynamic Segment;
3. Clear Autoration, API Key, Token, Password, Secret, Cookie, Session The equivalent value;
4. Clear Bearer/Basic, Common `sk-*`, GitHub Token, AWS Key, Google Key;
5. Replace mailboxes, user local paths, Temp paths and Windows absolute paths;
6. To control characters, fold blanks;
7. Finally intercepts 2048 characters.

`provider_error_message` And Livecycle. `error_message` Both use this Sanitizer. The error code only controls the character clean-up and 128 character cut-off, and is not reclassified by an artificial template.

### 6.4 Tool and Comand

Allow: Registry Tool Name, Command Category, Shell Kind, Controlled Safe Name, Exit Code, Signal, Timeout, Output Bytes, Trunched.

Ban: Tool Parameter, Tool Output Body, Full Command, Script, Parameter, Path, Cwd, Environment Variable. Safe Name can only be derived from commands Registry/Allowlist Generates that the text of the command cannot be simply cut off as " Security ".

### 6.5 Visits and reservations

Code dissensitisation is not all privacy control. ARMS Workspace Minimum authority, access to audit and reasonable retention periods are still required; Export results that contain the user or install a pseudoname ID cannot be freely shared. OTLP Header/License Key is not allowed to enter a screenshot, an example of a document or Git.

## Performance, capacity and reliability

### 7.1 Current defaults achieved

| Item                                 | Current value/behaviour                                    |
| ------------------------------------ | ---------------------------------------------------------- |
| Active Writer ceiling                | Each process 5000                                          |
| Model Status Active Call Upper limit | 1000                                                       |
| Model Status Inert Recycling         | 30 minutes inactive; Up to once a minute Sweep             |
| BSP Queue                            | 2000 Span                                                  |
| Export Batch                         | 100 Span                                                   |
| Batch Delay                          | 5 sec                                                      |
| Export Timeout                       | 3 sec                                                      |
| Session Flush                        | Default 1.5 seconds                                        |
| Process Shutdown                     | Default 1.5 seconds                                        |
| Metric Export Interval               | 5 minutes; Still on process exit best-effort flush         |
| Metric Series Upper limit            | View 250 per                                               |
| Trace Head Sampling                  | Root 10%; Son Span Inheritance Father Span Decision-Making |
| Histogram Min/Max                    | (a) Not recorded; Keep Count, Sum and Streamline Bucket    |
| OTLP Compression                     | Gzip                                                       |

### 7.2 Thermal Paths

- Writer Creates and Setters only handles small known inputs;
- No sync file or network I/O;
- Not going through Prompt, Messages, Header, Body or any big object.
- Endpoint Clean Border Cache;
- (a) Interrupting the error before the error takes place;
- Streaming records only First, Stall Count and Max Idle, without creating Event by Chunk;
- Token Metric uses monotonous Delta of cumulative values to avoid double reporting;
- Trace by BSP Off-step export, business does not wait for every Span to report.

### 7.3 Capacity and Decline

When the upper limit for Active Writer is reached:

```text
Deny creation of new span
    -> Return to shared No-op Writer
    -> pixcode.telemetry.creation_drop.count += 1
    -> onWarning (only one active alarm is reported before capacity recovery)
    -> Business continues
```

Runtme is currently visible at the far end of Health Metric. `creation_drop` and `abandoned`. BSP Queue Drop, Exporter Failure, Shutdown Timeout's exclusive Metric has not been realized and Dashboard should not assume that they exist. Complete Metric itself cannot be delivered at the remote end of the chain breakup, and there is still a need for a service data disappearance type alert or an external health check by Collector.

### 7.4 Sampling

Current CLI Straight Company ARMS, Root Trace used `ParentBasedSampler(TraceIdRatioBasedSampler(0.10))` 10% certainty Head Sampling; The same Trace son, Span, must inherit the father's Span decision and prohibit the creation of a missing tree in an independent span sample. Metric does not follow Trace sampling, and accurate traffic, success rate, Token and delayed fraction continue to be provided by full Metric.

The client Head Samping makes decisions at the start of the Span without knowing whether or not to fail or slow down. Therefore, the acceptance of the error Trace at this stage is also based on the cost/diagnostic trade-off of a 10% sample, which cannot be claimed to have failed and to have been retained 100% of the slow request. If later introduced, the client should be restored to AlwaysOn, which will be executed by Collect on full Trace:

- Failed, abandoned, slow Trace and rare Optimization retained as a priority;
- Exact QPS, success rate, Token and fraction still in Metric;
- Root + Link is two separate Traces, and the sampling results are independent;
- Collector must verify capacity, failure retention and Trace tree integrity, which cannot be superseded to the client's 10% Head Samping.

### 7.5 Metric Declining Caliber

- `PeriodicExportingMetricReader` the period is changed from 60 seconds to 5 minutes; DELTA I'm sorry, I'm sorry. CLI Normal shutdown still triggers the last best-effort Flush, the short life cycle process is not necessarily lost for less than five minutes.
- Histogram Close `recordMinMax`, avoids writing additional minimum and maximum values per time series; Count, Sum and Bucket remain.
- Duration/TTFT Histogram uses no more than 10, covering already existing SLO (a) Streamlining of the turning point Bucket; Attempts Histogram Reservations `1/2/3/5/8`. Adjustments only lower observation resolution and ARMS Points, without change Writer, Model Call, Tool or Session is the execution path.

## 8. Test and release door prohibitions

### 8.1 Modules and behavioural tests

At least verify:

- Canonical Key, type, number, unit for each Setter;
- Compatibility Alias exact/convert/omit;
- (b) Negative examples of Endpoint, Errror, Tool, Comand privacy;
- exactly-once End,`missing_terminal`, Session/Process abandon;
- completed/failed/cancelled/denied/discarded/backgrounded With Otel Status;
- (a) The results of operations and the number of times they are carried out when any border is dropped;
- Unknown/Absent/False/0;
- First Event heavy, Token Delta, Metric Label Alllowlist.

### 8.2. Pop-up Golden Test

Memoory Exporter Authentication:

```text
Turn -> Step -> Call -> Attempt
Turn -> Step -> Tool -> Command
Turn -> Compaction -> Call -> Attempt
Tool -> Call -> Attempt
Tool -> Foreground Child Agent Turn
Tool --Link--> Background Child Agent Turn Root
Trigger --Link--> Detached Operation Root
Retry = one Call + multiple Attempt
```

Checking simultaneously traceId, parentSpanId, Link SpanContext, traceState, isRemote And Query Production.

### 8.3 Integrity and Privacy

- Every one Model Operation has at least one call-in test;
- Every real one. Provider Attempt goes into Otel and SQLite simultaneously `model_usage`;
- Read Session Internal models such as Context, Web Fetch, Project Memory, and Title cannot be omitted;
- Stream/Non-stream I'm not sure what I'm talking about, but I'm not sure I'm going to do it.
- Snapshot/Hydration/Replay (b) Non-retroactivity;
- Getter, circular object, super long Error, Secret, URL Query, file path, mailbox, complete command cannot appear OTLP Payload.

### 8.4 Construction and integration

- Disabled Authentication SDK It's not like I'm not a good person.
- Standalone CLI With Disktop Packaged Agent Send real Canary;
- Packaged Build Cache Fingerprint Include Endpoint/Header/Service Name for construction input;
- `service.version` With bundle CLI (a) The same version;
- `pixcode.product.version` Consistent with the product installation package version;
- `pixcode.build.commit_id` Capable of locating construction;
- Tests performed before submission, `pnpm typecheck` and `pnpm lint`.

Main available tests:

```text
packages/telemetry/tests/agent-trace-runtime.test.ts
packages/telemetry/tests/model-api-recorder.test.ts
packages/telemetry/tests/agent-metrics.test.ts
packages/telemetry/tests/error-sanitizer.test.ts
packages/telemetry/tests/provider-endpoint.test.ts
packages/telemetry/tests/compatibility-adapters.test.ts
packages/telemetry/tests/otlp-integration.test.ts
packages/core/tests/runtime-agent-telemetry.test.ts
packages/core/tests/tool-agent-telemetry.test.ts
packages/bootstrap/tests/telemetry-bootstrap.test.ts
```

Paths relative to `apps/pixcode-cli/`.

## 9. ARMS Query, large disk and statistical calibration

### 9.1 Data Location

OTLP Trace In ARMS Trace Storage, OTLP Metric enters the indicator storage without the need for a new business "table". The target groups that need to be built are Saved Query, Dashboard and Albert Rule.

```text
OTel native fields
    serviceName / spanName / traceId / duration / statusCode

Resource
    resources.service.version
    resources.pixcode.product.version
    resources.pixcode.build.commit_id
    resources.pixcode.telemetry.schema_version
    resources.pixcode.runtime.surface
    resources.pixcode.device.installation_id

Span Attribute
    attributes.pixcode.execution.turn_id
    attributes.pixcode.<span_name>.outcome
    attributes.pixcode.model_attempt.provider_origin
```

Different. ARMS The console version may use visual conditions, SPL or the syntax of the price search, the syntax of the field remains unchanged.

### 9.2 Saved Query

Public conditions:

```text
serviceName : pixcode-cli-agent
and resources.pixcode.telemetry.schema_version : 5
```

Turn:

```text
and spanName : agent_turn
```

Attempt:

```text
and spanName : model_attempt
and attributes.pixcode.model_attempt.outcome : failed
```

429:

```text
and spanName : model_attempt
and attributes.pixcode.model_attempt.http_status_code : 429
```

Press Provider Error Can not open message

```text
and spanName : model_attempt
and attributes.pixcode.model_attempt.outcome : failed

Aggregation/Display:
attributes.pixcode.model_attempt.provider_origin
attributes.pixcode.model_attempt.provider_route
attributes.pixcode.model_attempt.http_status_code
attributes.pixcode.model_attempt.provider_error_code
attributes.pixcode.model_attempt.provider_error_message
attributes.pixcode.model_attempt.error_code
attributes.pixcode.model_attempt.error_message
```

Note: Provider When no structurally wrong text is returned, `provider_error_message` It can be empty; Network/DNS/Timeout When mistakes are usually made in Lifecycle `error_message`. Show both columns when searching for the barrier instead of using `coalesce` Sources of coverage vary.

The version compares at least:

```text
resources.service.version
resources.pixcode.product.version
resources.pixcode.build.commit_id
resources.pixcode.telemetry.schema_version
```

ARMS If semantic string is not supported `>=`, do not compare by dictionary `3.10` and `3.9`. Use exact versions to assemble, Build Commit/release time splitting, or add numeric version dimensions and upgrades Schema before data enters.

### 9.3 Dashboard

#### Agent Overview

- Turn Number, completed/failed/cancelled/Abandoned;
- P50/P95/P99;
- Actor Kind, Launch Surface, Runtime Surface;
- CLI Version, Product Version, Build Commit.

#### Model Call

- Logical success rate;
- Attempt/Call (a) Magnification rate;
- Retry recovery rate;
- Operation, Model Role, Call Cause;
- The Attempt distribution per Call.

#### Model Attempt

- Provider Kind, Origin, Model, Transport, API (a) Operation traffic;
- Physical success rate, P50/P95/P99;
- First Provider Event, TTFC, TTFT;
- HTTP Status, Provider Error Code, Failure Stage;
- Input/Output/Reasoning/Cache Read/Cache Write Token;
- Stream Stall Count with Max Idle.

#### Tool and Comand

- Tool Name Flow, Success Rate, Time-consuming;
- Permission Denied, Output Truncated;
- Command Category/Safe Name, non-zero Exit Code, Timeout, First Output.

#### Telemetry Health

- Creation Drop;
- Abandoned Press Span Name/Reason;
- (b) Disappearment of service data;
- Currently no exclusive Export Failure/Queue Drop Metric, should clearly identify the gaps.

### 9.4 Statistical formulae

All Span traffic matching `*.duration` Histogram Count, no more request Counter.

Default business success rate:

```text
completed / (completed + failed)
```

`cancelled`,`denied`,`discarded`,`backgrounded` and `abandoned` Show it alone. You can't sneak into the failure denominator.

Retry recovery rate:

```text
model_call.duration count where retry_state=recovered
/
model_call.duration count where retry_state in (recovered, not_recovered)
```

Attempt magnification:

```text
sum(pixcode.model.call.attempts) / count(pixcode.model.call.attempts)
```

Cache uses original Token:

```text
cache read token ratio =
sum(token where token_type=cache_read)
/
sum(token where token_type in (input, cache_read))
```

Specific Provider The Token definition may be different, and Dashboard must remain Provider/Model Screening does not allow all the manufacturers to merge the Cache semantically into a "hit ratio".

Prefer to Metric the exact flow, success rate, Token and delayed fraction; Trace is used for error messages, Endpoint, ID connections, and specific sample drills.

## Version and Schema Evolution

```text
service.version CLI Telemetry producer version
pixcode.product.version Desktop/product version
pixcode.telemetry.schema_version data contract version
pixcode.build.commit_id precise build identity
```

Destroy Attribute Key/Type/unit, Outlook meaning, Parent/Link Upgrade Schema Version when scaling up or Metric statistical denominator. New optional fields or Alias compatible usually do not require an upgrade, but must update the field dictionary, Golden Test and large disks.

Historical design and migration programmes are only for retroactive purposes and cannot be used as a basis for new reporting or realization.
