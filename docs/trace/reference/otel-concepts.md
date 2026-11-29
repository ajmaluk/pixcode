# OpenTelemetry concept and PixCode Take it or leave it

> Notes CLI Agent OpenTelemetry Concepts, Structures and PixCode Modelling constraints. The whole design and the way it's accessed. [CLI Agent Telemetry Design and Development Code](../cli-agent-telemetry.md).

## 1. General model

```text
Resource
    Describe the Telemetry producer
    |
    `-- TracerProvider
          |
          `-- Tracer(Instrumentation Scope)
                |
                `-- Trace
                      |
                      +-- Span
                      |    +-- SpanContext
                      |    +-- Attributes
                      |    +-- Events
                      |    +-- Status
                      |    `-- Links
                      |
                      `-- Parent/Child topology

Context
    In-process propagation of current Active Span and PixCode private association snapshots

Metric
    Aggregate signals across requests independent of a single Trace
```

These concepts have different responsibilities in the OpenTelemetry data model, and there is no relationship to be converted to Attribute:

- (a) Resources accompanying the export data, describing the producer;
- Context exists only in the course of running dissemination;
- SpanContext is the identity of Span's transmission.
- Attribute/Event/Status is Span data;
- Parent/Link is the structure between Span;
- Metric is another kind of signal.

## 2. Resource, Provider With InformationScope

### 2.1 Resource

Resource describes one Provider (a) The characteristics of the producer that are stable within the life cycle, such as:

```text
service.name
service.version
service.instance.id
deployment.environment.name
process.runtime.name
os.type
host.arch
pixcode.telemetry.schema_version
pixcode.product.version
pixcode.runtime.surface
```

It is appropriate to answer "which service, version, process and operation generated the data". Session, Turn, the login user will change, not belong to Resources.

The same source will be attached to many Span, but not business code to each Span to repeat call Setter. OTel SDK Combining Resources with Span data during export.

Trace Resources includes `service.instance.id` and `pixcode.device.installation_id`, to facilitate single diagnosis. Metric Resources deliberately removes these two high-base values, otherwise each short life cycle CLI The process creates a new time sequence.

### 2.2 TracerProvider and Tracer

`TracerProvider` It has processors, Expresser, Sampler and Resources. Current One CLI The process only creates an Owner, which contains a TracerProvider and a MeterProvider.

Tracer identifies "which library created these Span" by Institument Spope:

```text
name    = @pixcode/cli-agent-telemetry
version = Telemetry Schema Version
```

This Otel Investment Spope is not the same as Type Span Writer in the business code, nor is it. `scope.run()` the implementation role area.

## 3. Trace, Span and SpanContext

### 3.1 Trace

Trace is sharing the same. `traceId` The Span collection. It's not an object that needs to be created alone: when creating Root Span, it's created traceId Child Span inherited it.

PixCode Usually with one Lord. Agent Turn For a Trace. Creates another Trace when the back-office task or WorkFlow has an independent life cycle to preserve causality through Link.

### 3.2 Span

Span is a start-up, end-up and time-consuming job. It consists of:

```text
name / kind / start time / end time
attributes / events / status / links
spanContext
parentSpanId (if Child)
```

SpanName is the type of node for a stable, low base figure, e. g. `agent_step`,`model_attempt`. PixCode Do not repeat an extra with SpanName `span_type` Attribute, neither does Step Index or Model Name is spelled in SpanName.

`SpanKind.INTERNAL` For Turn Work within processes such as Step, Tool, Comand, Company, Call; `model_attempt` Use `SpanKind.CLIENT` Express Provider Request sent.

### 3.3 SpanContext

SpanContext is an immutable identity of Span:

```text
traceId
spanId
traceFlags
traceState
isRemote
```

It doesn't contain Session ID, UID I don't know, Prompt or Span Attribute. Parent and Link use SpanContext, not the whole Span.

`isRemote` Indicates whether the context is extracted from the boundary by remote transmission; Current CLI The causal reference that is captured from Active Span maintains the original value and cannot be changed to true at will for "looks like a cross-task."

## 4. Context and Active Span

Otel Context is a non-variable vector in the process. Node SDK Use `AsyncLocalStorageContextManager`, so Promise, `await` And Timer and the joint walk chain get each of them right in Active Span.

```text
scope.run(callback)
    |
    +-- context.with(childContext, callback)
    |       |
    | `-- callback within startStep/startTool/startCall
    | Automatically read the correct Active Span as Parent
    |
    `--Restore the caller Context after the callback ends
```

PixCode Save Runtime private in the same OtelContext `ActiveWriterContext`, which transfers the immutable Export Correlation, Current Writer and Tool Call ID. Business code cannot access private subject Key, nor should it be passed through layers. Session/Turn/Provider Paraphrasing.

Context itself is not exported, nor is it automatically attribute. Which associated fields need ARMS Search, have to `executionProjection()` Clear projection.

### 4.1 Context Relationship to Span Context

```text
Span ------Hold ------> SpanContext
  |
  `-- trace.setSpan(Context, Span) --> New Context

Context --trace.getSpan()---------> Current Span
Context --trace.getSpanContext()--> current SpanContext
```

Context is a " running-time packaging", SpanContext is "dispersible identity", and Span is "working object for which data can be recorded".

## Parent, Link and Causation

### 5.1 Parent/Child

Child Span shared with Parent traceId Child. `parentSpanId` Point to Parent. It expresses ownership of the same execution tree without asking Parent to be later than Child.

Writer automatically builds Child when it is enough for Active Span. Only if the delay, the parallel boundary or the new Runtme cannot rely on the current Context can the Causation be visibly captured.

### 5.2 Link

Link is the edge to another SpanContext when the new Span is created. Two Spans can have a difference. traceId. It's used for a relationship that's triggered by it, but not owned by it:

```text
Trace A                                     Trace B
tool_execution --Link(spawned_by)--------> agent_turn(root)
trigger span   --Link(triggered_by)-------> detached_operation(root)
old run        --Link(resumed_from)-------> recovery root
```

Link must be written when Span is created. Root + Link must be used visibly `ROOT_CONTEXT` Creates that the current Active Span cannot be secretly turned into Parent.

Link Attribute:

```text
pixcode.link.relation = spawned_by | triggered_by | resumed_from
```

### 5.3 `AgentTelemetryCausation`

PixCode Save the causal references required for delayed tasks with a strict type:

```ts
interface AgentTelemetryCausation {
  traceId: string;
  spanId: string;
  traceFlags: number;
  traceState?: string;
  isRemote: boolean;
  sessionId?: string;
  turnId?: string;
  toolCallId?: string;
}
```

The first five are Otil SpanContext; The last three are... ARMS Can not get folder:%s:%s It does not carry Prompt, Tool parameters or any business object.

The capture must take place at the movement boundary:

```text
Active Span
    |
    +-- captureCauseation() <- when enqueuing/creating child
    |
    `-- Parent end

Execute task later
    `-- Create Child or Root + Link with saved Causation
```

If you wait until later to read `context.active()` Getting another assignment, Span.

### 5.4 Current Crossing Process Borders

Current Agent Telemetry's Causation is mainly shared CLI Runtme and the rest of the world are connected. It's not even... Desktop/RUM Trace and CLI Agent Turn It's one thing. W3C Cross-process. Existing in the protocol `traceparent` Fields are broader RPC Tracing Infrastructure, cannot be assumed on this basis CLI Agent Writer finished autoinjecting/extracting.

Use Otel Propagator for injection and extraction if you cross the process boundary in the future `traceparent`/`tracestate`, and update the strict agreement Schema; Don't handwritten another Header. Agent Turn Whether or not to continue as Root + Link will need to be determined separately by the executive ownership.

## Attribute, Event, Status and anomalies

### 6.1 Attribute

Attribute describes the fact or final summary of Span. Fit Provider, Model, Token, Exit Code, Outcome, Fairure Page, etc., need filtering and aggregation values.

Attribute has a type and base, not a log text container. Dynamic Big Object, Body, Header or Full Error Stack cannot be plugged into Attribute.

### 6.2 Event

Event is the instant record of the Span life cycle:

```text
model_attempt
  10:00:00 start
  10:00:01 event: first_provider_event
  10:00:02 event: first_content
  10:00:05 end
```

Selection rules:

- "What/finally how much" is usually Attribute;
- "When" is usually Event;
- "For how long and with independent results" is usually Child Span.

Some milestones were written simultaneously by Event and eventually Attribute, for example. `markFirstContent()` Write `first_content` Event, too. `time_to_first_content_ms`. Event is used for single time series, Attribute is used for quick filtering and drilling without having to recalculate when searching.

### 6.3 Status and Business Outlook

Otel Status only `UNSET/OK/ERROR` Not enough to express business results. PixCode Use Span exclusive `outcome`:

| Outcome        | OTel Status | Meaning                                            |
| -------------- | ----------- | -------------------------------------------------- |
| `completed`    | `OK`        | Business is properly completed                     |
| `failed`       | `ERROR`     | Business failure                                   |
| `cancelled`    | `UNSET`     | Cancel, do not default system errors               |
| `denied`       | `UNSET`     | Permission or strategy denied                      |
| `discarded`    | `UNSET`     | It was definitely abandoned.                       |
| `backgrounded` | `UNSET`     | Command to backstage. Front desk observation over. |
| `abandoned`    | `UNSET`     | Writer was recovered without taking a normal fate. |

`failure_stage` This is the first time that the project has been implemented, and it has been done in the past few years. `error_category` It's a low base category. `error_message` Maintains source information after dissensitisation. The three complement each other and cannot retain only the classification.

## 7. Metric

Trace, "What failed?" Metric, "The overall failure rate and P95 How much is it? The Metric Series is determined by a combination of the Instrument and Label, and the high base figure Label raises questions of cost and correctness.

PixCode Writer records Metric at the same time as the facts are established, and doesn't use the exported Trace offline guess:

```text
Writer Setter / Terminal Latch
    +-- Span Attribute/Event
    `--OTel Metric (low cardinality label)
```

So in the future, even if Trace is sampled at the back end, Metric's count and Token's denominator remain intact. Session, Turn, Request, user, installation example, Endpoint and error message are all banned from Metric Label.

## 8. Baggage

Baggage is an arbitrary key that can be spread along the Context service and may be automatically injected into downstream requests. It's not "public Attribute" and it's more dangerous to spread than normal Span Attribute.

CLI Agent Baghage:

- Do Not Write UID, installation of ID, Session ID, Prompt, file path or Tool parameters;
- Do not turn to the model Provider Injecting Baggage;
- Any new Baggage field must be independently evaluated for recipients, life cycle and privacy.

Fields that need to be searched on multiple Span should be given priority by using Resources, Controlled Exporting or Trace Popping, and should not be placed in Baggage because it is "facilitated".

## 9. Common error zones

1. ** Context is a collection of common fields. ** Context does not export; There must be a clear choice between Resources or Attribute.
2. **SpanContext as span. ** SpanContext can only be associated and diffused and cannot write Attribute or end.
3. ** Yes Parent/Child Repeats all parent fields. ** The zoom has been expressed in structure, only the ID that the projection backend really needs to search for.
4. ** Because Parent ends first and then changes to Link. ** Parent can end first; Link is based on an independent life cycle.
5. ** Event statistics on independence is time-consuming. ** Event has no independent finality; Yes. SLO We'll build Child Span.
6. ** Combining logs, Trade and Metric. ** Three persons have different collection methods, privacy, base figure and query uses.
7. **Significant values in Span. ** Use stable Span Name, dynamic fact into controlled Attribute.
8. ** GenAI fields are internal to Schema.** `pixcode.*` is an authoritative field, compatible field is projected by Adapter.

## 10. Further reading

- [OpenTelemetry Specification](https://opentelemetry.io/docs/specs/otel/)
- [Context](https://opentelemetry.io/docs/specs/otel/context/)
- [Trace API](https://opentelemetry.io/docs/specs/otel/trace/api/)
- [Resource](https://opentelemetry.io/docs/specs/otel/resource/)
- [Metrics Data Model](https://opentelemetry.io/docs/specs/otel/metrics/data-model/)
- [Semantic Conventions](https://opentelemetry.io/docs/specs/semconv/)
- [Baggage](https://opentelemetry.io/docs/concepts/signals/baggage/)
