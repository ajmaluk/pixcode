# CLI Agent Telemetry Design and Development Code

> Status: Current achievement of norms. Telemetry Schema Version:6. Scope of application`apps/pixcode-cli` Inside. Agent, models, tools, commands and context compression links.

This text definition CLI Agent Trace's data model, chain sprawl, design constraints, access, privacy boundaries and basic queries. The full field, the bottom run time and the OpenTelemetry concepts are developed by thematic references. This paper, together with the topic reference and TypeScript Contractors, forms Telemetry Schema: The method signature and type binding is based on Contractors, and the field syntax and system binding is based on the document.

## 1. OpenTelemetry Data Model

PixCode Use the following OpenTelemetry data model description Agent Implementation:

```text
Resource: Telemetry producer (CLI version, product version, build, runtime, installation instance)
    |
    `--Trace: a complete execution chain
          |
          `-- Span: a piece of work with a beginning, an end, a time-consuming period and a result
                |
                +-- Attribute: The fact of this work
                +-- Event: a milestone that occurs at a certain moment when the work is in progress
                `-- Child Span: another internal piece of work with an independent life cycle

Metric: cross-request statistics generated from the same batch of low-cardinality facts, which does not depend on whether a certain Trace is retained
```

Lord Agent Turn The standard scale is:

```text
agent_turn
|
+-- agent_step
|   +-- model_call
|   |   `-- model_attempt [1..n]
|   `-- tool_execution
| +-- command_execution only exists when actually starting the OS process
| `-- model_call exists when the model is used internally by the tool
|
`-- context_compaction
    `-- model_call
        `-- model_attempt [1..n]
```

The semantics of each Span are as follows:

- `model_call` It's a logical model request, overwrite. Retry/Fallback (a) The overall results of the post-elections;
- `model_attempt` It's a real one. Provider (b) Physical requests;
- `tool_execution` (a) Is a registration tool for a single execution;
- `command_execution` is the command process that really starts in Tool, not the "breed type" of Tool;
- `agent_step` Yes. Agent Loop's step is not a single model HTTP Request.

Logical call for success rate `model_call` (a) To be a statistical object; Provider Success rate, 429/500, Endpoint and TTFT Here. `model_attempt` (a) To be a statistical object; Tool success rate `tool_execution` (a) To be a statistical object; Shell/Git Quit Code `command_execution` is a statistical object.

Definition of Resources, Context, SpanContext, Parent, Link, Event, Baggage and Metric and their PixCode in which use restrictions are specified [OpenTelemetry concept and PixCode Take it or leave it](./reference/otel-concepts.md).

## 2. Borders of observation facilities

| Facilities       | Purpose                                                                      | Boundary                          |
| ---------------- | ---------------------------------------------------------------------------- | --------------------------------- |
| CLI OTel Trace   | Single Agent/Model/Tool/Command Linkage and failure to drill.                | Page experience, business funnel  |
| CLI OTel Metric  | Flows, success rates, delayed fractions, Token, Telemetry Health             | Single Request Body               |
| CLI SQLite Usage | Local Model/Turn/Tool Details, set pages Usage, local reconciliations        | ARMS Long-range links             |
| App RUM          | Reader Page, Resources, API, front end anomalies and interactive experiences | CLI Agent Internal Execution Tree |
| `/event/report`  | Product behaviour, purchases, feedback, business funnels                     | Agent Performance, Trace          |
| Local Log        | Life cycle, artificial diagnosis, user-exportable information on barriers    | Automatically load Trace Payload  |

Trace doesn't write in local logs, nor does it pass. RUM Report. Even if the data eventually entered the same Aliyun account or Workspace Its data models and search portals remain independent of each other.

## 3. Design principles

### 3.1 The structure of the Otel expression, PixCode Define operational syntax

Parent, Link, Context, Span, Event, Status, Resources, using Otil raw capabilities; Turn Full use of business syntax for Step, Attempt, Reasoning, Cache, Tool Outcome `pixcode.*` field.

`pixcode.*` is the only authoritative field for internal queries. `gen_ai.*`,`http.*`,`server.*`,`process.*` It's a compatible alias from the same fact that is projected for external tools to understand, not to determine business in turn. API or an internal report.

### 3.2 Recorded at factual sources

Provider Record when returning Header HTTP (a) Status; First Contact; The process ends with a record of Exit Code. Telemetry should not require extra tectonic aggregate result objects from the business layer, nor should it be re-inferred or classified at a distance from the actual source.

```ts
attempt.setHttpStatusCode(response.status);

for await (const event of stream) {
  attempt.markFirstProviderEvent();
  if (containsContent(event)) attempt.markFirstContent();
}

command.setExitCode(result.exitCode);
```

Original Provider Error Message retains its intent after being allergic to the documents and paths, without first folding into a few error templates. The classification is only used as an additional low base-number dimension and does not replace the original information.

### 3.3 Creating a Span for an independent life cycle

Work that requires independent time-consuming, result-based, error-based, subnode or diagnostic entry creation, Span; Event; Individually using Attribute; Cross-request aggregate with Metric.

| Requirements                                               | Use                                                                           |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------- |
| The time and result of a Tool from beginning to end        | Span                                                                          |
| Tool, the moment to request permission.                    | Event                                                                         |
| Final competence determination                             | Attribute; If it depends on the time, there's a time at the same time, Event. |
| Provider Origin, Model, Exit Code                          | Attribute                                                                     |
| P95 Full success rate, total Token                         | Metric                                                                        |
| Which front desk operation triggers the backstage mission? | Link                                                                          |

No, it's not. `parse`,`prepare` This kind of short-term creation of a failed positioning value is a span; They usually mean... `failure_stage`. Only when that stage requires independence SLO Or the internal sub-tree is modelled as Child Span.

### 3.4 There is only one attribution of the original fact

Attempt Token `model_attempt` Exit Code only belongs to `command_execution`, Provider The error body is only recorded in the closest source, the first-time-claimed Span. Parent node records its outcome and fair status, without copying Child Token, error body or aggregate summary.

A small number of I. D.s will be for ARMS Query capabilities project key nodes, e.g. Turn ID, Logical Call ID. They're controlled queries for projection, not falsifying paternity with Attribute. I'll see the whole rule. [Schema Dictionary](./reference/schema-reference.md#16-id-dictionary).

### 3.5 Unktown does not equal False

Facts not observed should be omitted or clearly stated `unknown` I can't deduce it. `disabled` Cache Miss, request unfloated, `exit_code=0`. For example, normal Read Tool does not have process exit codes and therefore does not record Exit Code.

### 3.6 Telemetry is segregated from operational execution

The initialization of Telemetry, Context activation, Setter, Metric, export and shutdown failed to change business return values, anomalies or times. Disabled mode returns No-op Writer, business callers do not need to determine the status of switches separately.

### 3.7 Content data default prohibition on reporting

Prompt, Model Input Output, Reassoning Text, Tool Input Output, File Content, Full Command, HTTP Header, Body and URL Query is forbidden to enter Trace. Data that do not confirm the level of privacy may not be collected until the evaluation has been completed.

## Parent, Link and Independent Operations

Parent/Child Expressing the right of enforcement ownership in the same Article Trace; Link is the causal relationship between another independent Trace and the trigger.

```text
Does the work belong to a period of sync/await lifecycle owned by the current caller?
    |
    +-- Yes: Child Span, shared traceId, parentSpanId points to the caller
    |
    `-- No: New Root Span, use Link to point to the triggerer
```

Current agreement:

- General Lord Turn Yes, Root;
- Subagent by his father Turn Hang directly under Father Tool;
- Subagent and WorkFlow Child independently move to create new Root and Link to trigger;
- Title Generation, Goal Validation, Project Memoory, etc. Turn Working use `detached_operation`; Front desk execution as Child, queue/backstage/renewal of Root + Link;
- Parent can end before Child, which is not in itself the reason to switch to Link; Ownership and movement borders are the only ones.

```text
Synchronize Subagent:
agent_turn -> agent_step -> tool_execution -> agent_turn(child)

Backend Subagent:
Trace A: tool_execution ---- Link ----> Trace B: agent_turn(root)

Independent background work:
Trace A: triggering span -- Link ----> Trace B: detached_operation(root)
```

Delayed tasks must be called on schedule `captureCausation()`, the active subject cannot be read at the execution stage to infer a trigger relationship. `AgentTelemetryCausation` Save Otel SpanContext and a small number of query projectors; It's not a business subject.

Field naming, Lifecycle inheritance, Query Production and Span complete fields, as detailed [Span, Attribute, Event and Metric Dictionary](./reference/schema-reference.md).

## 5. Means of access

### 5.1 Use Typed Writer

Business code dependent `@pixcode/contracts/telemetry` . Each of Writer's Setters corresponds to a clear fact, with internal responsibility for Attribute Key, validation, dissensitisation, Event, Metric and external compatibility aliases.

```ts
const step = runtimeTelemetry.step({
  stepId: assistantMessageId,
  stepIndex,
});

return step.run(async () => {
  try {
    const result = await executeStep();
    step.finishCompleted(result === "continue" ? "tool_requested" : "turn_completed");
    return result;
  } catch (error) {
    if (signal.aborted) {
      step.finishCancelled("abort_signal");
    } else {
      step.finishFailed("unhandled", "unknown", error);
    }
    throw error;
  }
});
```

`run()` Writes the current Span into Otel Context, making the internally created Span automatically Child and centrally handles uncaptured anomalies and missing end-states. The normal branch of business should still have a clear and precise term. `finish*()`.

### 5.2 Final treatment and abnormal isolation

`try/catch` (a) Recording the known end-state of the business, e.g. user cancellation, denial of permission and failure of reconciliation; `run()` Treatment of uncapture anomalies `missing_terminal`. It is known that the branch of business provides precise semantics, but it is not possible to find out. `run()` Provide for abnormal isolation and final integrity.

Writer Use exactly-once Terminal Latch. First only `finishCompleted/Failed/Cancelled/...` Call effective, final call ignored; LATCH'S CALLING OOTEL SDK and Metric before closing to avoid a repetition of the end-state as a result of the observational anomaly.

### 5.3 Tool and Comand

```ts
const tool = telemetry.startTool({
  registeredToolName: toolCall.name,
  toolCallId: toolCall.id,
});

return tool.run(async () => {
  tool.markPermissionRequested();
  const decision = await requestPermission();
  tool.setPermissionDecision(decision);

  if (decision === "denied") {
    tool.finishDenied("user_denied");
    return deniedResult;
  }

  const result = await executeTool(tool);
  tool.setOutputBytes(result.outputBytes);
  tool.setOutputTruncated(result.truncated);
  tool.finishCompleted();
  return result;
});
```

Child:

```ts
const command = tool.startCommand({
  category: "git",
  commandCount: 1,
  safeName: "git.status",
  sandboxed: true,
  shellKind: "bash",
});

return command.run(async () => {
  const result = await spawnProcess();
  command.setExitCode(result.exitCode);
  command.setOutputBytes(result.outputBytes);
  command.finishCompleted();
  return result;
});
```

`safeName` It's a controlled order, not a complete order. Parameters, paths, scripts and environmental variables are prohibited from being reported.

### 5.4 Model Call and Attempt

Business call points only declare the business uses for which the model was called; Provider Adapter and the status recorder complete the actual request for facts. Caller should not be filled by hand UID, Session, Provider Origin, actual Model, Token, Cache, HTTP Error or TTFT.

```text
model_call(operation=agent_step, logical_call_id=L1)
|
+-- model_attempt(request_id=R1, attempt_number=1) -> failed 429
`-- model_attempt(request_id=R2, attempt_number=2) -> completed
```

`ModelApiTelemetryStatusSink` Listening uniform. Model Status Event, call in turn:

```ts
call.startAttempt(...);
attempt.setHttpStatusCode(429);
attempt.setProviderErrorCode("rate_limit");
attempt.setProviderErrorMessage(providerMessage);
attempt.markFirstProviderEvent();
attempt.markFirstContent();
attempt.setInputTokens(inputTokens);
attempt.setCacheReadTokens(cacheReadTokens);
attempt.finishCompleted();
call.finishCompleted();
```

Provider, Endpoint, Model Ressoning and Usage from API The true request/response of the containment layer is written. See full field. [Model Span Dictionary](./reference/schema-reference.md#11-model_call).

### 5.5 Independent operation and all LLM Access.

Turn The outside model work must be created first. `detached_operation` Let's get inside. `model_call` Automatically become Child. `operation` The use of controlled charges currently includes:

```text
goal_completion_verification
goal_title_generation
project_memory_extract
project_memory_dream
project_memory_recall
session_title_generation
tool_internal_model_call
web_fetch_processing
web_search
workspace_git_commit_message
workspace_generate_text
```

`agent_step` and `context_compaction` Separately carried by their own Span, not used `detached_operation` Package. Add LLM For entrances, the existing operation must be selected; Adds a new list only when the semantics and statistical dimensions of the execution vary. Details on the definition and call access for all Operations [Operation list in Schema dictionary](./reference/schema-reference.md#14-operation-enumeration).

## 6. Observation extension process

### 6.1 Add Span

```text
Need independent time/result/error/subtree?
    |
    +-- No: Attribute or Event
    |
    `--Yes: Can the existing Span be accurately represented?
              |
              +-- Yes: Add necessary Setter to existing Writer
              `-- No: Add stable Span Name + Typed Writer
```

Adding Span must be done at the same time:

1. (a) Defining the beginning and ending of the boundary;
2. Define Parent or Root + Link;
3. Adding the exclusive Star type and Writer to Contractors;
4. Remark in Runtime Canonical `pixcode.<span_name>.*` Key;
5. Define outcomes, failure forms, events and privacy;
6. Update [Schema Dictionary](./reference/schema-reference.md);
7. Add pamphlet, terminal, abnormally isolated, privacy and Metric tests.

### 6.2 New Fields

The following new fields must be identified:

- It belongs to Research, Executive Projection, Lifecycle, or some Span?
- Where was the original fact first established?
- What are the types, units, permissible values, missing syntax?
- Does it contain identity, content, path, URL, on the basis of documents or free texts?
- Will it be used in Metric Label; If so, does the base figure exist?
- Do you need it? GenAI/OTel Compatible aliases. Is the conversion intact?

Then add semantically explicit Setter to specific Writer. Business interfaces not to be exposed `setAttribute(key, value)`, and should not introduce a run-time Schema Registry or a secondary map layer.

### 6.3 Add Event

Event should be an instant milestone of diagnostic value and exposed by specific methods, such as `markFirstContent()`.(a) The need for a clear deweighting and frequency ceiling; Every Streaming Chunk is forbidden to write Event.

### 6.4 Add Metric

Metric must define denominators, instruation, Unit, Bucket and Label. Low base figure only, Label; Session ID, Request ID, Endpoint, bug messages, installation ID and user ID are forbidden to become Label. Metric, no. ARMS Trace search results are reversed and recorded directly by Writer when the facts are established.

## Privacy and performance constraints

### 7.1 Data allowed to be recorded

- Stable number, count, length, Token, HTTP (a) Status;
- Controlled Registry Tool Name and the command family Safe Name;
- Provider/Model the operational facts;
- After cleaning. Provider Origin and Route;
- Desensitivity, post-cut error type, error code and error message;
- The product generation installs a pseudoname ID, the controlled user's main subject ID and the executing connection ID.

The installation of ID is a persistent random pseudonym, not a hardware ID, or "anonymous risk-free data". User ID is currently recorded at the original value of the control subject ID, without additional Hash; Both can only be used for Trace queries, not for Metric Label.

### 7.2 Data Prohibited to Record

```text
Prompt / Message / Reasoning text
Tool input and output / file content / Patch
Complete Command/Parameters/cwd/Environment Variables
HTTP Header / Body / Cookie / Authorization
URL Query / Fragment / Username / Password
OTLP License Key or other Secret
```

Endpoint Cleans removal of usernames, passwords, Query and Fragment and addresses to emails, emails, emails, emails, emails, emails, emails, emails, emails, emails UUID, long numbers, long Hash and suspected Token Path Segment replacement placeholders; And it's done. `(providerKind, baseURL)` Use border caches. Error message first has a cut, then clears the documents, mailboxes, common local path and URL Sensitive part.

### 7.3 Thermal routing

Setr can only perform constant-level, small-object operations; Disable Sync Files/Network I/O Entire Prompt, Sequenced Large JSON Or report to Chunk. Span is exported via the BatchSpanProcessor step, batch, and Gzip. When reaching the maximum of 5,000 active Writers per process, new Span and recording Telemetry Health without blocking Agent.

Endpoint, dissensitization algorithms for error information and identity fields, and export of budget, capacity caps and downgrading behavior, as detailed [Runtime Reference](./reference/runtime-and-operations.md#performance-capacity-and-reliability).

## 8. ARMS Query

Trace's here. ARMS Apply monitoring/call chain analysis, not in RUM Experience the lookout. Basic filter conditions:

```text
serviceName : pixcode-cli-agent
and resources.pixcode.telemetry.schema_version : 5
```

Common queries:

```text
# All Turn
spanName : agent_turn

# Failed physics model request
spanName : model_attempt
and attributes.pixcode.model_attempt.outcome : failed

# A key node of a Turn
attributes.pixcode.execution.turn_id : <turn-id>

# Model request for a certain installation instance
spanName : model_attempt
and resources.pixcode.device.installation_id : <installation-id>

# All Retry Attempts for a certain logical call
attributes.pixcode.execution.logical_call_id : <logical-call-id>
```

Use of error query:

- HTTP 429/500:`attributes.pixcode.model_attempt.http_status_code`;
- Provider Original error code: `attributes.pixcode.model_attempt.provider_error_code`;
- Provider Original error message (desensitive): `attributes.pixcode.model_attempt.provider_error_message`;
- Error that terminates Attempt (usually) Transport/SDK Unusual: `attributes.pixcode.model_attempt.error_message`;
- Request address: `provider_origin` and `provider_route`, do not use original URL.

Accurate success rate, QPS Token and P95/P99 Use Priority OTLP Metric; Trace is used to locate specific execution samples. Full Saved Query, Dashboard and statistical formulae are detailed [ARMS References](./reference/runtime-and-operations.md#9-arms-query-large-disk-and-statistical-calibration).

## 9. Documentation, code and testing functions

```text
core specifications
    Data model + design principles + access methods + system boundaries

Topic reference
    OTel concept + complete field dictionary + Runtime/operation and maintenance details

TypeScript Contracts / Writers
    Compilable method signatures, enumerations, and attribute writing

Tests
    Executable proofs of topology, fields, final states, desensitization, compatible projections and exports
```

Main code position:

- Contracts:`apps/pixcode-cli/packages/contracts/src/telemetry/`;
- Writer Runtime:`apps/pixcode-cli/packages/telemetry/src/agent-trace-runtime.ts`;
- Context and final base class: `apps/pixcode-cli/packages/telemetry/src/agent-trace-support.ts`;
- Model -Status to Writer: `apps/pixcode-cli/packages/telemetry/src/model-api-recorder.ts`;
- Compatibility Adapter:`apps/pixcode-cli/packages/telemetry/src/compatibility-adapters.ts`;
- Metric:`apps/pixcode-cli/packages/telemetry/src/agent-metrics.ts`;
- OTLP Owner/Exporter:`apps/pixcode-cli/packages/telemetry/src/otlp-exporter.ts`;
- Facade: `apps/pixcode-cli/packages/core/src/telemetry/runtime-telemetry.ts`.

Maintenance rules:

1. Adding or modifying Span, Attribute, Event, Metric, Enumeration, Privacy and Statistical Scripts, requiring simultaneous updating of the Dictionary; Field semantics cannot be expressed by code alone.
2. (a) To update this document while changing the overall principles, access interfaces or boundaries; Field-level details only update the corresponding thematic references.
3. Migration process and evaluation records completed and then moved in `archive/`, may not be added to the current norm.
4. Upgrade Telemetry Schema Version when destroying fields, types, units, end-states or purges; Product version and CLI Version independently evolves.
5. Run tests, `pnpm typecheck` and `pnpm lint`.

## 10. Version axes

| Meaning                        | Fields                             | Current Source                                                          |
| ------------------------------ | ---------------------------------- | ----------------------------------------------------------------------- |
| CLI Telemetry Producer Version | `service.version`                  | `apps/pixcode-cli/package.json` Build Infusion                          |
| Desktop/Product Version        | `pixcode.product.version`          | (a) Product construction metadata; Document and code uncodified version |
| Data compact version           | `pixcode.telemetry.schema_version` | Contractors constant, currently 5                                       |
| Precisely build identity       | `pixcode.build.commit_id`          | Trustable. CI/Git Build metadata                                        |

When comparing the published effects of the report, both Schema Version, CLI Version, Produd Version and Build Company, cannot be used as one version of the field.
