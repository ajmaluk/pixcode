# CLI Agent Telemetry V4 V5 Full Optimization and Upgrading Design

> State: V4 historical review and V5 upgrade design Evaluation baseline: 2026-07-29 Warehouse achieves Evaluation starting point: Agent Trace V2; Model API Record V1; V4 is online; Schema: `5` Scope:`apps/pixcode-cli` Internal Agent;[Final norms](../cli-agent-telemetry.md)

## Purpose

The present paper retains the current review, the root causes of the problem, the trade-offs and the relocation plan, and answers:

1. Current CLI Agent How it actually works;
2. Which reliable capabilities should be retained;
3. Which capacities duplicated OpenTelemetry;
4. Context, Link, Model Span, identity and version of why they are adjusted;
5. How to upgrade, validate and roll back in stages.

Finally, the Span, Event, Attribute, Metric and Writer contracts are governed by the final norms.

## 2. One page conclusion

V4 lays the foundation for a complete Trace; V5 Continues to remove parent nodes to aggregate facts, tighten original error attributions and complete the Subagent internal pamphlet. The common core of the two rounds of upgrades is not rewrite Otel, but restore the correct division of labour:

```text
OpenTelemetry
  Resource / Context / Span / SpanContext
  Parent / Link / Event / Status
  ContextManager / BatchSpanProcessor / Exporter
                    │
                    ▼
PixCode domain semantics
  Turn / Step / Tool / Command
  Model Call / Model Attempt / Compaction
  pixcode.* canonical attributes
  Typed Writer / Privacy Cleaning / Query Projection
                    │
                    ▼
External compatible Adapter
  GenAI semantic conventions / ARMS aliases
```

Change in target:

- One. CLI There's only one process, Telemedry Runtime Owner;
- Otel Node Context Manager is the only truth about the event, Span.
- Business execution Context no longer disguise Otil Trace Context;
- Parent, Link, Dissemination Use Original Context, SpanContext and W3C Propagator;
- Model Call/Attempt Create and end borders within a real life cycle;
- Trace keeps only one queue of BatchSpanProcessor;
- Event means instant milestones, Span means work in progress, Attribute means facts/summary;
- PixCode It's an internal analysis of the truth. GenAI/ARMS By Adapter;
- Identity is regulated by privacy, not ordinary SHA-256 Called anonymity;
- `service.version` It's from the real thing. CLI Build, model product and Schema versions respectively;
- Uncompatible with old fields, press the Schema Version atomic switch report.

## 3. Feature Impact Brief

### 3.1 Targeted behaviour

- Turn Downwards. Step, Tool, Comand, Model Call, Attempt, Compaction;
- Turn Outside LLM The call is also clear, root operation;
- By device, user, Session, Turn, modelling, Provider, tools and operational search;
- Statistical flows, success rates, cancellation rates, time-consuming, TTFT, Token, Cache, Retry Recovery;
- App. Injection. ARMS, Standalone CLI (a) Initialization of the same Runtme factory;
- There's no change in the fault. Agent Results;
- Default not to use Prompt, file content, tools I/O Original URL I'm sorry, I'm sorry, I'm sorry.

### 3.2 Consumption

No direct UI interactive changes, consumption face:

- ARMS Call chain and Trace Explorer;
- ARMS/Grafana (b) Motionboards and alarms;
- Local Usage SQLite reconciliation;
- Telemetry health.

So this time no new review UI case datalog.

### 3.3 State Owner

| Status                | Current                                | V4                                |
| --------------------- | -------------------------------------- | --------------------------------- |
| Provider/Exporter     | `OtlpTelemetryRecordExporter` Examples | Process level Runtime Owner       |
| Activities Agent Span | `activeScopeStorage`                   | OTel `context.active()`           |
| Execution             | Multiple                               | Otel Context private value        |
| Model Activity Call   | `ModelApiTelemetryStatusSink.calls`    | Live Call/Attempt Writer          |
| Record Queue          | `QueuedTelemetryRuntime.queue`         | Delete                            |
| SDK Queue             | `BatchSpanProcessor`                   | One Trace Queue                   |
| Local Usage           | SQLite                                 | Keep independent sources of fact. |

### 3.4 Non-variant

1. Telemetry will always be sidelined;
2. There's only one in every process. Provider, Context Manager, Processor, Exporter;
3. Span only ends once.
4. Only live experience, not from hydration/recovery/remote Replay repair;
5. Decret, Prompt, Tool I/O and content of the document;
6. No third-party model Provider Internal communications Trace/Baggage;
7. A high base number ID can be used for Trace query and may not be used as Metric label;
8. Schema is independent of the product version;
9. Do not load Otil on close SDK;
10. Production path without sync files/networks I/O.

## 4. Current realization of facts

### 4.1 Agent Span Main link

```text
RuntimeTelemetryFacade
  ├─ startTurn
  ├─ startStep
  ├─ startTool
  └─ startCompaction
         │
         ▼
AgentExecutionTelemetryRuntime
  └─ tracer.startSpan
       └─ BatchSpanProcessor
            └─ OTLP HTTP/protobuf -> ARMS
```

Existing and should be retained:

- `scope.run()` Overwrite Sync and Promise;
- `end/fail/cancel` One-time finality;
- Leak Final Auto `abandoned`;
- Tool success/denied/cancelled/failed Separation;
- Process Active Writer and Activity Model Call has boundaries;
- Shutdown;
- Warning limit;
- The error-source cleansing, cutting and weighting of the same chain;
- Tool/Command Only upload short message after cleaning if the structure fails;
- Endpoint resolves caches and desensitizations;
- Gzip, bat, timeout, lined up;
- Desktop Injection with Standalone Initialization.

Old global idle TTL Remove entry when moving: It may interrupt the lawful length Turn/Command. V4 Turn/Step/Tool/Command Reliance on normal Terminal, Session/Process Butdown and Owner Registry: I'm not going anywhere. `run()` It's... Model Call/Attempt Use 30 minutes of inactive inert recycling, with a maximum capacity of 1000 activities Call.

### 4.2 Model API Current link

```text
Model Adapter / Runner
  │ ModelNetworkStatusEvent
  ▼
ModelApiTelemetryStatusSink
  │ Merge CallState / AttemptState
  ▼
ModelApiCallRecord / AttemptRecord
  ▼
QueuedTelemetryRuntime #First layer queue
  ▼
OtlpTelemetryRecordExporter
  │ Rebuild Span by startedAt/endedAt
  ▼
BatchSpanProcessor #Second layer queue
  ▼
ARMS
```

Current Overwrite Provider, Model, Transport, Reasoning, Token, Cache, TTFT, Retry, Stream Recovery/Stall, Provider/HTTP Error. The problem is it's with Agent Live Span uses different life cycles.

### 4.3 Current Context/Link/Resource

- `contracts/src/tracing/tracer.ts` Business. `TraceContext` And a set. ALS;
- `telemetry/src/agent-trace-support.ts` Again. `activeScopeStorage`;
- OTel Provider Unregistered Node Native Context Manager;
- `AgentTelemetryLink` Mixed SpanContext with session/turn/tool/operation;
- `spanContextFromLink()` All of them. `isRemote:true` And drop it. `traceState`;
- Resource released service, runtime, device, user Hash, `uid`; The semantics of identity and the sphere of role are not clear.

## Key issues and V4 decision-making

### 5.1 P1: Two sets of activities Context

GEN:

- Runtme Owner confiscation;
- Otel Context Manager did not become infrastructure;
- Self-build ALS Parent, Link, consolidation, aggregation.

Consequences:

- `context.active()` Unreliability;
- The new entrance is easy to forget about. ALS;
- Promise/Timer/EventEmitter Dissemination needs to be double-checked;
- BusinessTraceContext competes with Otel SpanContext concept.

V4:

- Registration `AsyncLocalStorageContextManager`;
- Otel Context is the only truth of the event Span;
- (a) The use of private subject Key;
- Original operations `TraceContext` Rename As execution/log correlation context;
- Business Context does not generate Otel ID, does not decide Parent.

### 5.2 P1: Model Span was rebuilt by Final Record

Consequences:

- Span Event;
- It's all about crashing. TTL (a) Inferences;
- Parent SpanContext is compressed and restored;
- Two layers and two sets of flush;
- Record Projection and Agent Writer is easy to drift.

V4:

- Start with logical call `model_call`;
- PHYsical request to start creating `model_attempt` Child;
- Network event updates
- Retry creates a new Attempt;
- direct end of the terminal;
- A combination of SQLite;
- Delete Trace Record Rebuild with Record Queue.

### 5.3 P1: Link not full-grown SpanContext

Correct rule:

- `isRemote=true` Context for extraction only from remote carriers;
- Capture retention with process `isRemote`;
- `traceState` (a) It must not be lost without reason;
- Link, yes. `{context: SpanContext, attributes?}`;
- session/turn/tool/operation Not SpanContext.

V4:

- Directly with process `span.spanContext()`;
- Use by mail-crossing process W3C `traceparent/tracestate`;
- Use Propagator extract without hand spell SpanContext;
- Independent storage.

### 5.4 P1: Runtme Owner Possible Repeat

Current plant accepts both `runtime`,`agentExecution`, with Endpoint creating itself. ♪ If every Session Initialize, repeat. Provider, Exporter, Queue, Timer.

Fixed priority:

```text
Explicitly inject the full Runtime Owner
          │
          ├─ Yes -> Direct reuse
          └─ None -> The process startup configuration is created once
                         │
                         └─ No configuration -> Noop Owner
```

Endpoint does not cover injections into Owner; All Session Quote the same Owen.

### 5.5 P2: Load at close SDK

`bootstrap.ts` Static Import Exporter, Exporter Static Import SDK.

V4:

- Noop judges ahead of dynamic reports;
- Only load when enabled SDK/Exporter/Context Manager;
- Process-level initialization Promise protection against double loading;
- `--help`/ None Endpoint/Visible close test SDK Don't go into module cache.

### 5.6 P2: No real use Span Event

Current Self-Construction `Span.addEvent()` (a) Is empty; Agent Span hasn't called native Event. Model stall/retry Only the final Attribute is folded, and evidence is missing on the time axis.

V4:

- First program event, first content, first text, ball, fallback, personal state use typed Event;
- Retry is new Attempt Span;
- Eventually. TTFT, stall count/max @Adribute: @Attribution: @Adribute: #Feb14 #Feb14
- Do Not Record Every chunk/token, request_sent, completed.

### 5.7 P2: User identity in Resource

Users will log in, exit, switch, and do not meet the life cycle stability of the Resource.

V4:

- Owner holds dynamic energy; Desktop login, logout and account switching to refresh through controlled update channels;
- Every one Agent Turn Root (including Child) Agent Turn) Only once the current identity is read at the time of creation, creating a non-transformable snapshot;
- Decached Root default not project user identity, only by Link/parent_turn_id Expressing causality;
- Child Span inherits Root snapshots, no repeat calls from Resolver, existing Span does not write back;
- Resolver omits user identification and records health signals when error is dropped without blocking business;
- Only limited projection of Span, which requires independent search;
- `unknown`, empty equivalents of sentinel omitted;
- Once confirmed in compliance, device establishment ID can be used as a stable source;
- Metric does not want user/device/session/turn.

### 5.8 P2: SHA-256 It doesn't mean it's anonymous.

Current Desktop/Standalone Saltless for user IDs SHA-256. It's a definite pseudonym:

- Low entropy accounts can be dictionaries reversed;
- Cannot rotate;
- (a) Do not lower the base figure;
- Individual data governance requirements will not be lifted.

V4:

- Prolonged backend issued opaque telemetry subject;
- Currently Desktop converts account identification to unreadable stability at a trusted Host border `user_subject_id` Original account numbers, mailboxes and login not entered Agent;
- The sub-project is a pseudonomized personal data that does not declare anonymous or act as Metric Label;
- omit user IDs when no compliance mark is available;
- device MID is randomly installed, no longer Hash;
- Random Session/Turn/Request/Tool ID doesn't repeat Hash.

### 5.9 P2: Public field reproduction without boundaries

ARMS (b) The absence of guarantees of any form of Attribution by the ancestors, and therefore the partial projection is necessary; But you can't copy everything.

V4:

- Otel Native trace/span/parent No mirroring. `pixcode.*`;
- Span local facts only write local canonical;
- Only projection is necessary for independent retrieval;
- The projection requires a statement of origin, purpose, level of privacy, target, Span;
- High base figure projection does not enter Metric.

### 5.10 P2: Old V3 had planned to wait for Child to end Parent

Otel allows Parent to end before Child. Telemetry forced waiting to pollute, add quotes, and may be permanently delayed by detached work.

V4:

- Parent ends when his business is completed;
- The real-owned Child by business `await`;
- There is no need to wait.
- queued/background/fan-out Work with the new Root + Link.

### 5.11 P3: Tool mixed with Comand

Tool includes lookup/validation/permission/hook/execute/serialize; Command describes the subprocess. Read/Write No problem exit code, missing value cannot be converted `0`.

V4:

```text
tool
  ├─ command # only command execution tool
  └─ Other ongoing internal work
```

- Tool/Command It is father and son Span, not doing a " replacement type " in operation;
- Use of the first edition of the Mission `permission_requested/permission_decided` Event; Only the actual need for independence. Duration/SLO , the new Span review is introduced. `permission_wait`;
- Only in Comand;
- Only records available data and allowlist subcommission;
- Do not keep complete records command/args/cwd/env/stdout/stderr.

### 5.12 P3: Version source misled by obsolete distemperation

2026-07-30: Currently the warehouse root product version of the baseline is as follows: `3.6.1`, CLI Build Version As `0.16.1`.`apps/pixcode-cli/packages/cli/package.json` It's... `0.1.0` Just workspace subpackages of metadata. Existence in repository `v3.6.2` Tag, however, is not the version of the truth of the current branch; It's old. `dist/pixcode.cjs` And Desktop Staging `bundled-agents/darwin-arm64/glm/pixcode.cjs` Nor can it be used as a version of the truth.

Old dist/staging Bundle is not the version of the truth. Current CLI Boild from `apps/pixcode-cli/package.json` Injection `__CLI_VERSION__`; Desktop metadata reads a version of the database's root product construction metadata. The formal packing must be rebuilt first. Agent, cannot directly reuse local status products that have not been validated.

The historical gap is that the only thing left is the resource. Agent Your own running version, cannot be identified separately Desktop/Product version.

V5 Continue `service.version=CLI bundle Actual built-in version` and `pixcode.product.version`; Standalone omits the outer layer when it has no product. App Visible Injecting Product Version, release re-generated bundle, and verify:

- `--version`=`apps/pixcode-cli/package.json`=`service.version`;
- About = product package/build metadata=`pixcode.product.version`;
- `pixcode.build.commit_id` Available;
- Schema Version is independent of the integer `5`.

V4 is online; The current source fact, Metric, and Subagent booms have devastating changes, so the atoms are upgraded to V5, not double-written with V4.

## 6. Rules for the use of primary models

### 6.1 Resource

Resource describes "Who Generates Telemetry" in Provider Stability within the life cycle.

Suitable for:

- `service.name`,`service.version`;
- `deployment.environment.name`;
- `service.instance.id`;
- product version, runtime surface, build commit, Schema Version;
- accredited compliance ID.

It's not suitable. Session, Turn, current users, Model, Tool, Request ID.

Metric Resources also maintains the first edition `service.instance.id` avoid multiple CLI Cumulative time series of processes and restart reset Override each other; . Aggregation of cross-examples when searching. Only Collator verified DELTA Temporality and ARMS Multi-producer syntax is followed by a strip-off example of ID in the Collator polymer layer. Users, equipment, Session And execute ID not to enter Metric Resources.

### 6.2 Context and SpanContext

```text
OTel Context
  ├─ Current active span
  ├─ Baggage (default no business identity)
  └─ PixCode private values
       ├─ execution correlation
       └─ typed writer anchor
```

Context is an inflexible, performing vector; It will not be uploaded or searchable by itself.

Entitlement snapshot from Context; Context saved aggregate/writer Anchor quotes unchanged, but anchor is a privately owned controlled variable counter. Operations cannot read, freeze, copy or modify it.

SpanContext contains only trace ID, span ID, flags, state, isRemote, not business ID/Attribute.

### 6.3 Parent and Link

Parent condition:

1. is the same end to end;
2. There's only direct execution;
3. Trace should be shared and sampled for decision.

Otel Link can point to any SpanContext; V4 only used it for independent Trace's queued, fan-out/fan-in, background, Child Agent And recoupable. New Root must be visible to `ROOT_CONTEXT` Creates and feeds Link to make Sampler visible when creating Span.

Parent is not judged by who ends later.

### 6.4 Event, Attribute, Span, Metric

```text
Need independent duration/status/children?
  ├─ Yes -> Span
  └─ No
      ├─ Final stable fact -> Attribute
      ├─ There is a specific time of occurrence -> Event
      └─ High frequency aggregation -> Metric
```

A few facts can be expressed in two ways:

- `first_content` Event to the timeline;
- `time_to_first_content_ms` Attribute for aggregation;
- `stream_stalled` Event for detail;
- `stall_count/max_idle_ms` Attribute gives a summary.

### 6.5 Baggage and dissemination

Baggage will copy downstream. Header, no. ARMS Query column.

Default:

- No, no, no, no. user/device/session/prompt;
- Do not turn to the model Provider Injection;
- Do not currently enable business Baggage; The future, even if it's just for faith. PixCode Process boundaries disseminate low-risk routing value, and the field, the scope of dissemination and the retention period must also be reviewed separately;
- The main connection depends on SpanContext and the controlled Attribute projection.

Trusted cross-process:

```text
Parent context
  -> propagator.inject(traceparent, tracestate)
  -> typed protocol metadata
  -> child propagator.extract()
  -> remote trigger Context
       ├─ new Agent Turn -> ROOT_CONTEXT + Link
       └─ trusted same-trace RPC -> remote Parent
```

New Agent Turn It's always Root; Desktop/RUM Trigger link only through Link association, no Turn Turned into a remote Child.

## 7. V4 Target Runtime

### 7.1 Single Owner

```text
AgentTelemetryRuntimeOwner
  ├─ Resource
  ├─ AsyncLocalStorageContextManager
  ├─ TracerProvider
  ├─ BatchSpanProcessor
  ├─ OTLPTraceExporter
  ├─ Tracer
  ├─ optional MeterProvider
  └─ health counters

Session A ─┐
Session B ─┼─> Same Owner
Subagent ──┤
Model ─────┤
Tools ─────┘
```

Initialize and close each time. `forceFlush()` For testing, diagnostics and community sputdowns only.

### 7.2 Scope

Scope:

1. Get Parent from the current OtelContext;
2. Create Span;
3. Pass. `context.with()` (a) Operational implementation;
4. Operations call typed Writer where they occur;
5. (b) Business appearances to normal or field end; Unusual, canceled by Spope;
6. Telemetry is abnormally isolated.

An abnormally thorough "Span must shut down" and do not guess the end of business. Normal return without submission of finals as `abandoned(missing_terminal)` Success cannot be assumed by "no anomaly".

Fail-open It has to be covered. `context.with()` and Writer constructs itself:

- Writer created failed to return No-op Writer;
- (a) Performing a business without Telemetry Context when the Context failed before activation;
- Recalling has entered, even if Context Manager is wrong, waiting only for the same business created Promise, and never running back;
- Terminal Latch first closes in memory and then calls SDK/Adapter/Metric;
- Setter/Finish/Exporter Unusual does not cover business return values or original anomalies.

### 7.3 Life cycle

```text
Turn:  |--------------------|
Step:     |------|
Child:       |----------|
```

Child can be later than Parent ends. If business has to wait, business itself `await`; Otherwise, independence should be judged.

### 7.4 Subagent/Workflow Child

Parent or Link:

```text
Front desk: Main Turn -> Agent Tool -> Child Agent Turn -> Step/Call/Attempt/Tool
Backstage: Main Turn -> Agent Tool -- Link --> Child Agent Turn ROOT -> Step/...
```

Child Runtime Re-entry Process Level Telemetry Port, every Step, model request and tool call inside must continue to divide Span. The front desk is waiting by Father Tool, using real Parent; The visible backstage can end and sample independently, using Root + Link.

## 8. Event Programme

Recommendations:

| Span          | Event                   | Properties             |
| ------------- | ----------------------- | ---------------------- |
| Model Attempt | `first_provider_event`  | None                   |
| Model Attempt | `first_content`         | None                   |
| Model Attempt | `first_text`            | No text                |
| Model Attempt | `stream_stalled`        | bounded idle bucket    |
| Model Call    | `fallback_selected`     | transport, reason code |
| Tool          | `permission_requested`  | None                   |
| Tool          | `permission_decided`    | result category        |
| Command       | `termination_requested` | reason                 |
| Compaction    | `fallback_selected`     | strategy, reason       |

`permission_requested/permission_decided` Only happens when a real user ' s decision is made; `not_required` Just write the final Attribute, not make Event.

Not recommended:

- `request_sent`/`completed`(with Span) start/end Repeated);
- Every one SSE chunk/token;
- Original log, error stack, command, tool I/O, Prompt.

Retry:

```text
model_call
  ├─ model_attempt #1 ERROR
  └─ model_attempt #2 OK
```

Current Not Defined `retry_scheduled` Event; Retry by New Attempt Span and `attempt_cause/retry_delay_ms` Expression. Event/Attribute The volume budget refers to the final code in a uniform way, and the stall detail is kept together even when the ceiling is dropped.

## Canonical, Adapter and Projection

Three types of output:

1. Otel Structure: trace/span/parent/status/time/kind;
2. PixCode canonical:`pixcode.<span_name>.<property>`;
3. External compatibility: GenAI, Otel Semconv, ARMS alias.

Writer:

```text
writer.setRequestedModel(model)
          ├─ pixcode.model_attempt.requested_model
          └─ adapter -> gen_ai.request.model
```

Each Adapter map can only be:

- `exact` Semantics, types, units;
- `convert`: with clear conversion and testing;
- `omit`: Semantics are uncertain.

It is forbidden to fill unknown in disabled, requestted when effictive, Tool status when exit code.

The limited query projection does not maintain the second matrix in the upgrade plan. Fields, Targets, Span, Privacy and Consumers Unanimously Reference [Section 9 of the Final Regulation](../cli-agent-telemetry.md#9-query-projection); The migration achieved and the Dashboard had to be accepted by the matrix at the same time.

## 10. Privacy

| Category        | Example:                              | Policy                              |
| --------------- | ------------------------------------- | ----------------------------------- |
| Secret/Content  | Key, Header, Prompt, Files, Tools I/O | Discard                             |
| Person identity | Mailbox, cell phone number, Oouth UID | Host Generate opaque subject/Ignore |
| Execution ID    | Session, Turn, Request, Tool Call     | As it is, controlled reservation    |
| Category        | Model, Provider, operation, outcome   | But as it is,                       |
| Unbounded text  | URL Errors, commands, paths           | Structured/cleaned/cut              |

URL:

- Reservations scheme/host/port/After cleaning route;
- Delete query, fragment, userinfo;
- Replace Mailbox, UUID, long numbers, hash/token-like, tenant/account segment;
- Purge result press Base URL Cache.

Error saving original source closest type/code/message and record it independently HTTP status, Provider code/message, phase; category/retryable Just additional analysis and control of the facts, without covering the original anomalies.

Writer creates interfaces that only narrow Telemethry Description: approved ID, stable enumerator and cleaned short strings. Prohibit the use of Tool args/definition I'm sorry, I'm sorry, I'm sorry. URL or Provider Opts to Telemetry. Decriptor is a normal Type of Type Type Type of Type Type Type, does not include Schema DSL.

`finishFailed(stage, category, error?)` Allows the reception of unknown objects at an abnormal or structurally failed border and the completion of cleansing and Failed finality in the same Terminal Latch. Sanitizer immediately read from the Allowlist scale name/message/code/status/retry-after; No cache, no return, no return. `JSON.stringify` I don't read. response/request/config. Candidate string is first severed and then properly cleaned. If malicious Getter or Sanitizer fails, only keep type/code/stage and by `unknown` as an error classification.

Messages. Secret/URL query/path This can be followed by a cut to the final limit; Original stock is not passed.

Compand allows exclusive company, anallowlist subcommand, exit/signal/duration, output bytes/truncated, timeout/cancel reason; Can not open message args/cwd/env/stdout/stderr.

## 11. Performance

Thermal path requires:

- Only memory writing;
- No Sync I/O;
- None JSON stringify/Deep copy;
- Do Not Scan Prompt/Tool output/big error;
- Do not create duplicate Owner;
- Not Business Call `forceFlush()`;
- Only wash short strings.

Numerical doors for capacity, Batch, Export, Shutdown, Metric Series and network size are restricted only [Sections 15 and 16 of the Final Regulation](../cli-agent-telemetry.md#15-metric-design) Maintenance, upgrade plan does not copy the second easily floatable value.

No global first edition TTL♪ And not every one ♪ Setter/Child Update the ancestor time. Normal, Session (a) The port is closed by Tedown and Processe Shutdown; Model Status event driven without passing `run()` It's... Call/Attempt Additional maintenance light `lastActivityAt` Sweep at the state event entrance once per minute, 30 minutes when inactive `missing_terminal` Shut up.

Overload order:

1. Lower;
2. Drop Span, Root write overflow count;
3. Keep as much as you can. Turn/Model Call terminal;
4. Collator failed endlessly;
5. Warning limit;
6. Health Metric Records drop/failure;
7. Do not block business.

Baseline covers disabled, healthy, timeout, 200 Step/Turn,1,000 active Call, SSE HF chunk, span shutdown; Watch the startup, CPU, heap, event-loop Delay, queue bytes, drop, shutdown and business.

## 12. The relocation phase

### Phase 0: Norms and Versions

- (a) Final specifications and the design of this upgrade;
- Schema Version=`5`;
- Span/Event/Attribute catalog;
- ARMS V4 Query;
- Version acceptance design.

Acceptance and inspection: field privacy integrity; Every Span Parent/Link (a) Clear; High base figure projection is clear.

### Phase 1: Process level Owner

- Add Runtme Owner;
- (b) Fixed injection priorities;
- Introduction `@opentelemetry/context-async-hooks`, only one is registered and enabled at process startup `AsyncLocalStorageContextManager`;
- Disabled path dynamic impact;
- Buttondown, etc.;
- Source Writing, Compit, Schema `5`.

Acceptance and acceptance: over Session Single Provider; Injection is not covered; Disabled Unmounted SDK.

### Case 2: Context and Link

- Spope Change `context.with()`;
- (a) The use of private subject Key;
- Delete Agent active-span ALS;
- Capture uses native SpanContext;
- Reservations traceState/isRemote;
- Cross-process W3C Propagator;
- Rename business TraceContext.

Receiving and Inspection: Promise/Timer/EventEmitter/And it's not a string; same-process remote=false; extract remote=true; trajectory; Model requests are not disseminated; Front desk, Child. Agent Turn Same as the trigger Tool and with Trace `parentSpanId`, Specular Backstage Child uses new `traceId` and Link points to trigger Span.

### Phase 3: V5 Writer

- Turn, Step, Tool, Compaction typed Writer;
- canonical + Adapter;
- Child and Usage only write to each source Span/Metric; Delete Parent Summary, `TurnAggregates` / `ModelCallAggregates` And the finality. `writeAggregates()`;
- `finish*()` Only receive the finality, failure phase, error classification and original anomalies of this node, do not receive business results or Usage/(a) Summary of counts;
- All failed Span uses atoms `finishFailed(stage, error_category, error?)`;`failed` is not accepted for the wrong classification; or
- Create interface to narrow Telemetry Description;
- (b) terminal hyenas, etc.;
- Telemetry Abnormally Separated, Including Writer Constructed and `context.with()`;
- Parent doesn't wait for Child.

Receiving and Inspection: success/fail/cancel/abandoned; Field type; Adapter exact/convert/omit.

### Phase 4: Command Child

- Command tool to create Command Child;
- Only in Comand;
- executable/subcommand allowlist;
- timeout/signal/cancel;
- output size/truncation.

Receiving and Inspection: Read/Write No exit; Scripts and stderr are not available; Tool/Command The terminal can be distinguished.

### Phase 5: Model Live Span

- Call start create Live Span;
- Attempt start creating Child;
- `call_cause` Use `initial | continuation | fallback_replacement | recovery` (a) Fixed billing;
- Transport/Provider Adapter offers Attempt Fairure Stage at the point of real failure. `response`;
- milestone/stall/fallback Use Event;
- Retry creates a new Attempt;
- Call, terminal ends directly and writes SQLite;
- Delete Recod-> Span Rebuild.

(a) Acceptance and acceptance: the real time; retry Tree; Event/TTFT (a) Consistency;(a) Error cleaning; abandoned; SQLite/ARMS Logical call reconciliation.

### Phase 6: Complete LLM Access.

At least:

- normal Step;
- Compaction streaming/non-stream/fallback;
- Session title;
- Goal summary/title;
- Completion verification;
- Git commit message;
- Web search/fetch processing;
- Read session context extract/synthesize;
- Workspace generate text;
- Subagent/Workflow Child;
- New Provider Adapter.

Checking the caller upwards from the final Model adapter; Every true request has Attempt. `read_session_context`,`web_fetch_processing` To write both Usage and ARMS.

### Case 7: Event, Metric, Report

- typed Event;
- Telemetry health;
- Turn/Tool/Model RED Metric;
- success/cancel/retry recovery;
- p50/p95 duration/TTFT;
- token/cache/provider/model breakdown.

It's from Metric Investment. Counter/Histogram/UpDownCounter, UCUM Unit, time for recording, legal Label and Histogram Bucket are subject to the final regulation of section 15. CLI Fixed `AlwaysOnSampler`; At the time of the drop, Collector/ARMS Do tail Sampling. Straight Company ARMS All Traces entered in library, precise success rate and Token denominators are always from Metric when Tail Sampling is not supported.

Achieving borders:

- Trace shares the same source as Metric and CLI/Product/Schema/Commit Four version axes;
- Durbanization Histogram is recorded only once after the Terminal Latch has won.
- Token Counter adds a single-tangible volume record to the factual boundary of Attempt Usage Setter, without waiting Call/Turn End;
- Token only write the source Attempt and low base, no more copy to Call/Step/Turn;
- Metric Label allows only standard fields, which prohibit devices, users, Session, Turn, Request, Endpoint, error body and command body; Practical requests Model ID is long and protected by Series Cardinality Limited.

The error link must be additional to the "facts of fact":

- Transport captured original abnormal object only following Telemetry's dedicated observation back into active activity Attempt/Call Writer, do not write to SessionEvent, Product Log or FieldResult;
- Canonical `error_type/error_code/error_message` From original anomalies, only dissensitization and long limits;
- The displays produced by the Business Re-test classification, `error_category` And Metric Label can only be an additional projection, not covering the original anomaly;
- Remove Unconsumpted Provider/Model/Error Fingerprints and string-based guesses. Model (a) Factory drums; Metric's. `model` Use actual requests protected by the Series ceiling Model ID.

Business flows use the Duration Histogram's own count, without creating a duplicate Counter with Label. TTFT, Stall and so on, Detail Establishment must go through every process, Series, compressed bytes and ARMS Cost Canary.

### Phase 8: Canary

1. Test Environment Schema 5;
2. (b) Local genuine requests;
3. CI Packing of products;
4. Desktop injection;
5. Start-up of Standalone;
6. ARMS Trace Explorer;
7. SQLite reconciliation;
8. 24 hours health;
9. Assessment of storage volumes and base figures.

### Phase 9: Production Switch

- Not double-written two full Traces;
- One build, only one output. Agent Schema;
- The report is switched by Schema 5;
- Historical V2 reservations;
- Delete old ALS, Record queue/reconstruction Old alias/contracts;
- SQLite Usage is reserved.

## 13. Documentation implications

Contracts:

- `contracts/src/telemetry/agent-execution.ts` Remove mixed Link, define V5 Port/relation/Writer;
- `contracts/src/telemetry/index.ts` Remove Record for Trace Reconstruction Only;
- `contracts/src/tracing/tracer.ts` Rename BusinessContext, delete pseudoOtel Span/Empty `addEvent()`.

Telemetry:

- `telemetry/package.json` Add Node Context Manager; Add Metric when independent Metric signals are enabled SDK/Exporter;
- `telemetry/src/bootstrap.ts` Owner, lazy load, dynamic source, V4 source;
- `telemetry/src/otlp-exporter.ts` Only responsible. Provider/Processor/Exporter, registration Context Manager;
- `telemetry/src/agent-trace-runtime.ts` V4 Scope/Writer It's not like you're a real person.
- `telemetry/src/compatibility-adapters.ts` Centralize maintenance of GenAI, standards HTTP/Server and ARMS (b) Alias; Canonical Writer does not rely directly on external naming.
- `telemetry/src/agent-trace-support.ts` Delete ALS, Reservations limits/terminal/sanitizer;
- `telemetry/src/model-api-recorder.ts` live Model Writer + Usage projection;
- `telemetry/src/runtime.ts` Delete TraceRecord Queue;
- `error-sanitizer.ts` and Model Adapter's Endpoint Descriptor keeps and strengthens the test.

Core/Bootstrap:

- `core/src/telemetry/runtime-telemetry.ts` V5 Port, unspelled Otil contact;
- `core/src/tool/executor/telemetry.ts` Tool Writer + Command Child;
- Turn/Step/Compaction Writing facts at the true border;
- `bootstrap/src/app/create-app.ts` Only process level, Owner;
- Subagent/Workflow Protocol Dissemination W3C Context;
- `services/src/pixcode-agent/agentTelemetryEnv.ts` Injection of physical version and dynamics update, adjusting our own entrepreneurity policy;
- Desktop built continues to inject from the root version.

Test:

- telemetry runtime: Context, Parent/Link, terminal, limits;
- exporter: Resource, single owner, schema/version;
- OTLP Integration: real protobuf Tree/Event;
- model: Call/Attempt, retry, stall, cache;
- core: Tool/Command, abnormality, cancellation, mission;
- packaged E2E: OTLP We're going to need a real version of this.

## 14. Validation

### 14.1 Single Matrix

| Dimensions | Cases                                                                                    |
| ---------- | ---------------------------------------------------------------------------------------- |
| Scope      | sync, async, throw, reject, cancel, double technical, Context failed, No-op exactly-once |
| Context    | nested, parallel, timer, emitter, missing parent                                         |
| Link       | same process, remote, tracestate, invalid carrier, Turn Root+Link                        |
| Turn       | success, failed, cancelled, abandoned                                                    |
| Tool       | success, denied, failed, cancelled                                                       |
| Command    | exit 0/nonzero, signal, timeout, missing exit                                            |
| Model      | success, retry recovery/exhausted, cancel, abandoned                                     |
| Stream     | SSE, HTTP, first content, stall, recovery                                                |
| Cache      | hit, write, none, unknown                                                                |
| Reasoning  | unsupported, disabled, level, budget, adaptive, unknown                                  |
| Privacy    | URL, email, token, path, commd, provider error, malicious Getter, circular object        |
| Capacity   | span/detail/event/queue I don't know, limits. shutdown/capacity Competition              |
| Identity   | I'm sorry, login, logout, Switch, searchr, old Span.                                     |
| Metric     | type, unit, bucket, label, multi-process reset                                           |
| Version    | CLI project package, product root, Desktop build metadata, bundle, Resource              |

### 14.2 Integration

Local Capture OTLP Protobuf, claiming:

- Trace/Span ID is legal with Parent;
- Link Reservations traceState;
- Child Agent Turn New Root and Link points to remote trigger;
- Event timestamp is correct;
- Only stable fields;
- Schema=`4`;
- service.version and CLI bundle is consistent;
- Packaged Desktop product.version It's the same as the product built metadata;
- None Secret/Content;
- gzip/protobuf Can be decoded.

### 14.3 ARMS Manual acceptance

Trigger Normal Turn, Tool, Command, retry, Compaction, Turn External title, Child Agent♪ Wrong, cancel. ♪Inspection:

1. Tree complete;
2. Call/Attempt Parent is right;
3. Root Link can be located;
4. Event on the axis of time;
5. status/outcome Correct;
6. provider/model/reasoning/cache (a) Reasonable;
7. Compliance;
8. - Unprivileged diagnosis of lack of privacy;
9. product/schema version correct.

### 14.4 SQLite reconciliation

Press logical call for comparison with time window ARMS Call/Attempt,`model_usage`, Turn Summarizing, retry recovery, token/cache token.

Sampling, crash, capacity drop, Disabled, network failure can cause differences, but must be explained by the Health Council.

### 14.5 Interdiction of works

```text
pnpm typecheck
pnpm lint
```

And run telemetry/core/bootstrap Single measure and actual OTLP Integrated testing.

## 15. Versions and releases

| Fields                             | Source                                 | Example:            | Time for change         |
| ---------------------------------- | -------------------------------------- | ------------------- | ----------------------- |
| `service.version`                  | Actual CLI bundle                      | `0.16.1`            | CLI Release             |
| `pixcode.product.version`          | Outer layer product built-up mettadata | `3.6.1`             | Product release         |
| `pixcode.build.commit_id`          | build metadata                         | commit SHA          | Each build              |
| `pixcode.telemetry.schema_version` | contract                               | `5`                 | Change in data compacts |
| `service.name`                     | Telemetry Fixed Constant               | `pixcode-cli-agent` | No change in deployment |

Pack the door:

1. Implementation `pixcode.cjs --version`;
2. Read CLI Project package, project package root and Desktop built metal;
3. Read Desktop built metadata;
4. Start packing. Agent Send Trace;
5. Decoding OTLP Resource;
6. The assertion. `--version`=`service.version`=CLI project package;
7. About=`pixcode.product.version`= Product package/build metadata;
8. The assertion, Schema. `4` And, um... `unknown`.

It prevents old dist, error Cache, Desktop from being old Agent, Resource version drifted.

## Rollout and Rollback

Suggested switch for migration period:

- `PIXCODE_AGENT_TELEMETRY_SCHEMA=4`;
- `PIXCODE_MODEL_TELEMETRY_ENABLED=0` Total closure;
- Event detail;
- identity projection;
- Collector/ARMS Tail Sampling Policy.

CLI The end does not provide a Ratio Head Sampling switch, fixed AlwaysOn. Tail Sampling does a full library capacity assessment when it is not ready. The client sample cannot be used to pretend that it is "100% retention error."

Canary:

```text
local -> CI packaged CLI -> internal Desktop
      -> small cohort -> all production
```

Each level of observation Agent/model latency, startup, heap/event loop, export failure/drop, ingration volume, privacy sample.

Rollback:

- Revert complete build or close Telemetry;
- Do not run in parallel V2/V4 Two Tree;
- SQLite Usage is not affected;
- History ARMS Data will not be deleted;
- Dashboard selects by Schema;
- Backend failure closes/drops sampling, does not roll back Agent Operations.

## 17. Risks and pending recognition

Compliance:

- device MID Whether to allow as a source;
- Issuance/rotation of user telemetry subject;
- (i) reservation/search rights;
- Provider error message allowlist;
- Model ID can be used as Metric label.

Platform:

- ARMS Link display/search capability;
- ARMS Event Retrieving/compatibility.

Technical:

- Remove Second ALS Then callback dissemination gap;
- Each. Provider (a) The sequence of events on the Internet;
- Cross-process scheme;
- Child Root/Link UI Readability;
- Event storage volumes;
- Schema synchronized with Dashboard;
- Remote workspace trusted baseary.

Mitigation: Context condition test, Provider Status machine tests, protocol runtime schema, Link + coordination double positioning, Event ceiling/sampling, Dashboard pre-building, protocol alloliist.

## 18. Completion of definitions

- [ ] Single process sheet Owner;
- [ ] Disabled Unmounted SDK;
- [ ] Otel Context is the only activity, the Span truth;
- [ ] Business Context does not disguise Otel;
- [ ] Parent/Link/remote/tracestate Correct;
- [ ] Turn/Step/Tool/Command/Model/Compaction Tree is right;
- [ ] All LLM The entry points are static lists and dynamic validation;
- [ ] Model Call/Attempt To live Span;
- [ ] There's only one trace queue;
- [ ] Event for instant milestones;
- [ ] Tool/Command (a) Exit code is not confused;
- [ ] Adapter exact/convert/omit (a) Testing;
- [ ] (a) Privacy review;
- [ ] Secret/Content No access to payload;
- [ ] Metric without a high base;
- [ ] SQLite/ARMS An explanation of the reconciliation;
- [ ] There's nothing wrong with the failure. Agent;
- [ ] Performance to meet the budget;
- [ ] `service.version` equals CLI bundle version;
- [ ] Packaged Desktop product.version Equal to product versions;
- [ ] Schema=`4`;
- [ ] ARMS Dashboard/Query/Alert Switching;
- [ ] typecheck/lint/Integrated testing passes;
- [ ] Actual installation package completed OTLP Receiving and Inspection.

## 19. References

- [OpenTelemetry Context](https://opentelemetry.io/docs/specs/otel/context/)
- [OpenTelemetry Trace API](https://opentelemetry.io/docs/specs/otel/trace/api/)
- [OpenTelemetry Resource](https://opentelemetry.io/docs/specs/otel/resource/) / [Resource Data Model](https://opentelemetry.io/docs/specs/otel/resource/data-model/)
- [OpenTelemetry Baggage](https://opentelemetry.io/docs/concepts/signals/baggage/) / [Propagators](https://opentelemetry.io/docs/specs/otel/context/api-propagators/)
- [OpenTelemetry Semantic Conventions](https://opentelemetry.io/docs/specs/semconv/)
- [OpenTelemetry GenAI Registry](https://opentelemetry.io/docs/specs/semconv/registry/attributes/gen-ai/)
- [ARMS Trace Explorer](https://help.aliyun.com/en/arms/application-monitoring/developer-reference/use-trace-explorer-to-query-traces)
- [Current Turn Trace](./turn-trace-observability-v2.md) / [Model API The facts.](./model-api-observability-v1.md)
