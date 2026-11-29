# CLI Agent Execute Trace: Chain, Schema interface with burial site

> State: Historical V2 design, only for retroactive use; Current implementation and development of constraints [CLI Agent Telemetry Final Regulation](../cli-agent-telemetry.md) Yes. This is... CLI Agent Observable v2 master norm. Existing [Model API Observability](./model-api-observability-v1.md) Continue as v1; `Model Call` / `Model Attempt` Not abandoned, but become a sub-point for new implementation of Trace.

## Summary of the review

The business only states that:

1. What are you doing, for example? `context.compaction`.
2. Ended in some business synonym, for example, Step is back to being abandoned.

Business does not fill:

```text
uid / device / app version
sessionId / queryId / turnId / stepIndex / parentSpanId
provider / baseURL / model / transport / thinking
token / cache / retry / duration
error code / error message / HTTP status
```

This information is generated automatically by Spope, Adapter, Recorder and Error Sanitizer.

```text
AgentTelemetryRuntime
├── Scope: Turn / Step / Tool / Compaction / Detached Operation
├── Model Recorder：Logical Call / Physical Attempt
├── Schema Registry: Operation / Outcome / Error / Exclusive fields
├── AsyncLocalStorage: In-process parent-child context
└── OTel Backend: BatchSpanProcessor -> OTLP -> ARMS
```

Key decision-making:

- A real one. Agent Turn It's a Trace, no. Session Make growth, Trace.
- Step, Tool, Company Turn Inside Span.
- Subagent, Sidecar and Turn External model entry independent of Trace, associated with Link.
- Do Not Provide Arbitrary `track(name, properties)`.
- OTel Span, ARMS SDK And Parent ID does not enter the business interface.
- No one can build Span by Chink, Delta, Token or Tool Progress.

### 1.1 Current state of achievement

\_Other Organiser

- `Turn -> Step -> Tool/Compaction -> Model Call -> Model Attempt` Use real Otel Parent/Child Relationship.
- Session/Goal Title, Goal Complete Verification, Workspace General Text uses independent Root; Subagent/Workflow Child Turn Link captured while using Spawn. Detached Operation also takes Link when it starts active in Spope; Cross Turn The history Link awaits P1 Link Cache.
- App. Injection. `TelemetryRuntime`/`AgentExecutionTelemetryPort`; Standalone CLI In existence. OTLP Creates an environment variable on its own `TracerProvider + BatchSpanProcessor`.
- Session, Turn, Query, Actor, Step Index, Provider, Model This post is part of our special coverage Global Voices 2011.
- Model v1Record continues to be kept and executes Trace by posting v2 with real Otel Parent; SQLite Usage Observability does not change.
- Error message unified dissension and cut, Error code, Provider code/message, HTTP Status, error case and fingerprint continue to enter Model Span.
- Active Span, Active Turn And Record Queue has a hard ceiling; Active Span has 30 minutes inactive TTL Every one. Turn Maximum 200 retained Step/Tool/Compaction Span, spills only in Root summary.
- Model Call captures his father at the beginning. ALS The context can also accurately recaptulate what is still active. Turn/Step/Tool , the other call is not erroneously recorded.
- New Son Scope or Visible Causation, when it comes, must refresh the current ancestral activity and then clean up the rest. TTL Expired Span; The resumption of implementation after long suspensions will not keep us active. Turn Mistake. `abandoned`.
- We're not going to lose the route. Agent.

This is not done:

- ARMS Motionboards, alarm rules and production sampling strategies.
- 30 min Link Cache and enabled/disabled CPU, RSS, Webbyte baseline.
- Repo Wiki and model connectivity tests, etc. CLI Outside model portal.
- Backstage Bash Current Tool Span means "successful start of the backstage mission"The final time-consuming/exit status of the back-office process remains `BackgroundTask*` The incident did not yet result in an independent Linked Span. We can't do this when we're looking at the backstage success rate. `commandStatus=backgrounded` Consider it a final success.
- `ReadSessionContext` and `WebFetch` The model request in the tool is entered ARMS Trace, but not yet written locally `model_usage`, the current local SQLite cannot therefore serve as a complete reconciliation of the two types of transfers.
- History RUM/Local SQLite still has an error text to report or drop the drive path; It's only new. CLI Agent Trace does not copy Tool's original error and does not change the old chain's retention and compatibility contract. Subsequent exercises should be followed by the harmonization of erroneous classifications, dissensitization strategies, lengths and retention cycles.

### 1.2 2026-07-27 Integrity and privacy strengthened

After this round of review, CLI The inner implementation chain is uniformly understood by the tree below. Tool Span records " Tool Framework Execution ", the Bash sub-process state is a Tool-specific field; The two cannot be combined into a success rate:

```text
Agent Turn
├── Agent Step
│   ├── Model Call
│   │   └── Model Attempt 1..N
│   └── Tool
│ ├── Tool framework results: completed / failed / denied / canceled / abandoned
│ ├── Tool performance: permission / command / filesystem / serialization
│ ├── Bash command results: completed / failed / timed_out / canceled /
│       │                  spawn_error / backgrounded
│ └── Model Call in Tool (WebSearch / WebFetch / ReadSessionContext)
├── Context Compaction
│   └── Model Call -> Model Attempt 1..N
└── Turn summary: step / model / tool / compaction / token / cache / retry

Detached Operation (Title, Goal Verification, Workspace Generate)
└── Independent Root -- Link --> Trigger its Turn/Tool
```

Boundary(s) that must be maintained during this round:

- All registered tools are measured by the number, time-consuming and tool frame results of the regional tool list in Registry; Unencrypted or unresolved utility name `unknown` drums to avoid any tool name generated by the model to form a high base figure or to carry user content.
- Bash Additional executed file names for statistical security, classification of commands, number of orders, sub-process status, exit codes and time-consuming.
- Bash Executable file names only allow from built-in public orders Registry; Custom scripts, dynamic expressions, unknown commands are unified to `other`, the composite command is unified to `compound`.
- ARMS Never accept Bash original commands, parameters, work catalogues, stdout/stderr, Tool Input/Output or `commandHash`.`commandHash` is a local diagnostic field already in place, not as a remote dimension.
- Toool Original Error Text is defaulted ARMS, upload only stable error types, error codes, stages, and fingerprints. Model API Errors can be uploaded as dissensitized, unlined, after-cut message, easily Provider The barrier.
- Local SQLite already exists `tool_usage.error_message` (a) Be of historical competence; This round does not add or expand the original error Drop the disc and then individually design the local retention length, dissensitization and migration policy.
- Trace, RUM And local Usage Store is by-pass: export or landing failure is controlled only warning, cannot interrupt the Tool Result durability, model running or Turn Main link.
- Turn The aggregation must distinguish between model failure/cancellation, tool failure/denied/cancelled, and cannot only count the total number of calls.
- Model Recorder encounter process closing, 30 minutes idle TTL or active-call When the capacity is phased out, the loginal Call / Physical Attempt dimension that does not exist must be used as the main entry for the loginal call/ Physical Attempt `abandoned`, and records `terminal_missing=true` (b) The reasons for the control; It means that the observing life cycle is incomplete and not counted. Provider Error rate.
- Standalone Telemetry shutdown has to be pressed `Model -> Tool/Step/Turn -> Queue -> Exporter` (a) To close the door sequentially; Still active. Agent Span from deep to shallow tags `abandoned`, avoid being isolated when exiting Model Span.`abandoned` It's the observation integrity state, Otel Status. `UNSET`, counting separately but not polluting business failure rates.
- All strings Attribute has a uniform maximum length before export, avoiding abnormal objects, user-defined Provider/ Model/Tool The name causes single Span expansion.
- The host's in. `PIXCODE_TELEMETRY_USER_SUBJECT_ID` Only if subject to a controlled ID `user_subject_id`; Old Variables `PIXCODE_TELEMETRY_USER_ID_HASH` It has been abandoned and removed from the environmental boundaries of the sub-process. Current Disktop Host SHA-256 (b) Generate stable aliases; It's a correlation key, not an anonymous commitment. `deviceMid` Only boundary, blank and path separator identifiers are accepted; Degraded illegally to a lack of equipment association.
- Error Text Cleanup URL The common nudity prefixes must also be identified outside the Header, Mailbox, IP and local paths, and ARMS LicenseKey form; The original text, which could not prove safe, should not enter Tool Span.
- Provider Base URL Parse input, cleanup root and LRU Cache must have a hard ceiling; URL userinfo/query/fragment Never go into Trace. Attribute accepts only limited values and avoids individual anomalies Provider The response has torn the whole thing apart. OTLP batch.

The performance principle is a non-quantifiable list that has been generated by the reuse tool. `perf` Metadata: The Trace packaginger reads only small objects and maps fixed fields, does not re-scan Output, does not copy commands and outputs, and is not calling the threading Flush. The name of the Bash security order was analyzed once at the existing performance attribution stage; Super-long commands exceeding 8 KiB do not enter parser, downgraded directly to `other` And omitting that can't be reliably calculated `commandCount`; The correction failed or the dynamic command was similarly downgraded to a low base barrel.

## 2. LLM Chain range

### 2.1 CLI Inside link.

| Access.                           | Scope                      | v2 Operation                           | Model Call Parent |
| --------------------------------- | -------------------------- | -------------------------------------- | ----------------- |
| Main/Subagent/Workflow Model Step | Each. Turn                 | `agent.step`                           | Step              |
| Auto/Manual/Response              | Turn                       | `context.compaction`                   | Compaction        |
| WebSearch                         | Tool                       | `tool.web_search`                      | Tool              |
| WebFetch Content Processing       | Tool                       | `tool.web_fetch.process`               | Tool              |
| ReadsessionContext extract        | Tool                       | `tool.read_session_context.extract`    | Tool              |
| ReadsessionContext Summary        | Tool                       | `tool.read_session_context.synthesize` | Tool              |
| Session Title                     | Sidecar.                   | `session.title_generation`             | Root + Link       |
| Goal Title                        | Sidecar.                   | `goal.title_generation`                | Root + Link       |
| Goal complete verification        | Turn Front block operation | `goal.completion_verification`         | Root + Link       |
| Git Commit Message                | Workspace Operation        | `workspace.git_commit_message`         | Root              |
| `workspace/generateText`          | Workspace Operation        | Controlled Purpose Map                 | Root              |

`workspace/generateText` It's clear. Turn Outside protocol entrance. It should be whatever it takes. `querySource` Move to Controlled `purpose`by CLI Map Operation.

All CLI Production model call final. `AiSdkModelAdapter`. Classification priorities:

```text
Explicit Operation
  -> Current Scope default operation
  -> legacy querySource Registry
  -> other + unclassified health counter
```

So the omission of the classification call won't disappear, but... `other` There must be an alarm.

### 2.2 Known CLI External gap

| Flow                    | Current facts                               | Decision-making                                          |
| ----------------------- | ------------------------------------------- | -------------------------------------------------------- |
| Repo Wiki               | `packages/services` Direct request Provider | P1 In CLI ModelPort or the same Port                     |
| Model connectivity test | Host sends a genuine small request          | Independence `admin.model_probe`, do not enter Agent SLO |
| `stream-animate`        | Independent Experiment Package              | Not PixCode Agent Production Trace                       |

P0 completion calibration is "CLI Agent All LLM Flows, not " Whole Product" LLM The flow.

## 3. Trace Up-to-earth

### 3.1 Turn Main Tree

```text
invoke_agent pixcode                         Root / INTERNAL
├── pixcode.agent.step                       Step 0 / INTERNAL
│   ├── pixcode.model.call                   Logical Call / INTERNAL
│   │   ├── chat <model>                   Attempt 1 / CLIENT / error
│   │   └── chat <model>                   Attempt 2 / CLIENT / ok
│   ├── execute_tool Read                  Tool / INTERNAL
│   └── execute_tool WebFetch              Tool / INTERNAL
│       └── pixcode.model.call
│           └── chat <model>
├── pixcode.context.compaction               INTERNAL
│   ├── pixcode.model.call                   SSE Call / error
│   │   └── chat <model>
│   └── pixcode.model.call                   HTTP Fallback / ok
│       └── chat <model>
└── pixcode.agent.step                       Step 1
```

- Turn Use GenAI `invoke_agent` Semantics.
- Tool Usage `execute_tool` Semantics.
- Physical Attempt is remote `CLIENT` Span.
- Local Call Aggregation SDK Retry, so it is. `INTERNAL`.
- `pixcode.span.type` is the stable query field, which does not require a board resolution of the Span name.

### 3.2 Authoritative borders

```text
command accepted
      |
      | queueWaitMs is just a property
      v
active turn reserved + turnId allocated
      |
      +--> START Turn
      |      ├── context init / hooks
      |      ├── compaction
      |      └── step 0..N
      |
      +--> TurnComplete / TurnError / cancel
             |
             v
           END Turn
```

Turn The initialization failure before the first model request must be covered.

Step From `assistantMessageId` After distribution, until the end of the decision-making on models, tools and restoration:

```text
START Step
  -> Model Call
  -> zero or more sibling Tools
  -> completed / discarded / cancelled / failed
```

`stepId = assistantMessageId`.`stepIndex` By Turn Scope strictly incrementally distributed, prohibited from `iteration`, Tool number or log extrapolation.

### 3.3 Parent Policy

| New Node           | Parent                                               |
| ------------------ | ---------------------------------------------------- |
| Step               | Recent Turn                                          |
| Tool               | Most recently. Turn back when missing and tagged     |
| Compaction         | Recent Turn, Skip. Step/Tool                         |
| Model Call         | Tool > Detached Operation > Compaction > Step > Turn |
| Attempt            | Create it Logical Call                               |
| Detached Operation | Root, only visible Link                              |
| Child Turn         | Root, pick up Link with Spawn only                   |

Responsive Command hangs even if triggered in the Step Error Stack Turn. Causation use `triggeringStepIndex` / `recoveredFromLogicalCallId`, do not use the wrong Parent expression.

### 3.4 Link

```text
Parent Turn
└── execute_tool Agent
      +---- Link ----> Child Agent Turn

Parent Turn
      +---- Link ----> Session Title

Previous Turn
      +---- Link ----> Goal Verification
                            +---- Link ----> Continuation Turn
```

Reason:

- Background Child may be later than Parent Turn Over.
- Title: Fire-and-forget.
- Goal Verification takes place in the next round Turn Before.
- Foreground/Background Child uses the same scale to avoid structural drift.

Link is available when the target Span is created. Cross Runtime, unchangeable, sequencable `TelemetryLink`, do not call Active Spope or Span Handle.

## 4. Schema

### 4.1 Unique position and layering

```text
apps/pixcode-cli/packages/contracts/src/telemetry/
├── agent-execution.ts v2 Operation, Context, Link, various Scope and narrow Port
└── index.ts already has v1 Model Call/Attempt and unified export entrance
```

`@pixcode/telemetry` Only Spope, Resorder, Otel Maps and Exporter. Core/Adapter Reliance only on Contractors, do not import Otel or ARMS.

For the moment, `agent-execution.ts` v2 schema, to avoid the removal of small files that jump from one another for catalogue form; ♪ When ♪ Model When moving v1 to v2 for naming, press `common/operations/model-api/ports` Do mechanical splits, but the external unified entrance is still maintained. `@pixcode/contracts/telemetry`.

Schema uses a four-layer combination without a giant interface filled with Optional fields:

```text
Resource Context
      -> Execution Context
            -> Span Record Base
                  -> Turn / Step / Tool / Compaction / Operation
                  -> Model Call / Attempt
```

```ts
interface TelemetryResourceContext {
  serviceName: string;
  serviceVersion?: string;
  deploymentEnvironment?: string;
  runtimeSurface: RuntimeSurface;
  identity: {
    state: "authenticated" | "anonymous" | "unavailable";
    userIdHash?: string;
    deviceMid?: string;
  };
}

interface ExecutionContextSnapshot {
  executionTraceId?: string; // Existing CLI/log ID, not OTel TraceId
  queryId?: string;
  sessionId?: string;
  parentSessionId?: string;
  turnId?: string;
  stepId?: string;
  toolCallId?: string;
  actor: { kind: ActorKind; agentName?: string };
}

interface TelemetrySpanRecordBase<TType, TOutcome> {
  schemaVersion: "2";
  recordId: string;
  type: TType;
  context: ExecutionContextSnapshot;
  operation: OperationName;
  timing: {
    startedAt: string;
    endedAt: string;
    durationMs: number;
  };
  outcome: TOutcome;
  error?: SanitizedTelemetryError;
}
```

Resource is injected by Backend as Otel Resources, without requiring each business construction.

### 4.2 Field Ownership

| Fields                    | Producers                                | Operational behaviour     |
| ------------------------- | ---------------------------------------- | ------------------------- |
| Operation                 | Registry / Call Intent                   | Select Constant           |
| Actor                     | Scope                                    | Do Not Fill               |
| Session/Turn/Step/Tool ID | Spope Read from Field Object             | Do Not Fill               |
| OTel Trace/Span/Parent    | Backend                                  | Not visible               |
| `stepIndex`               | Turn Spope counter                       | Do Not Fill               |
| Provider/Model/Endpoint   | Adapter Final Parsing Results            | Do Not Fill               |
| Thinking                  | Model Catalog + Final Provider Options   | Do Not Fill               |
| Token/Cache/Finish        | Adapter Normalization                    | Do Not Fill               |
| Retry/Transport/TTFT      | Model Runner                             | Do Not Fill               |
| Duration                  | Scope/Recorder                           | Do Not Fill               |
| Outcome                   | Boundary of the authoritative life cycle | Select the legal finality |
| Error                     | Normalizer/Sanitizer                     | Only original `unknown`   |
| Child Summary             | Scope Registry                           | Do Not Fill               |

Requires business to fill in simultaneously `modelId`,`turnId` or `durationMs` It's... API It's all considered to be a design failure.

Rules of succession:

| Layer                   | Scope of succession                | Overwrite Rules                                                               |
| ----------------------- | ---------------------------------- | ----------------------------------------------------------------------------- |
| Resource                | All in ProcessSpan                 | Bootstream only set up, operations not covered                                |
| Turn Execution Context  | Step, Tool, Compaction, Model      | From Current CLI `TraceContext` Quick, no reverse.                            |
| Step/Tool Identity      | Each subpoint                      | Facade extracts from the subject; More internal calls cannot be rewrited      |
| Actor                   | Current Agent Turn The whole tree. | Child Agent Create your own Actor, not your father. Agent Actor               |
| Operation               | Current Scope Model Call           | Visible Controlled Intent Overrides, Cross Detached/Child Turn No inheritance |
| Provider/Model/Thinking | Current Model Call/Attempt         | Always use Adapter 's final real value, not inherited from father Span        |
| Error/Outcome           | Current Node                       | Child Error does not automatically rewrite Parent Outcome                     |

### 4.3 Operations, Exchange Kind, Actor Separate

Operating uses and standard Otel uses are separated:

- `pixcode.operation.name`:`context.compaction` Wait. PixCode Operational purpose.
- `gen_ai.operation.name`:`invoke_agent`,`execute_tool`,`chat`.
- `pixcode.execution.kind`:`turn|step|tool|sidecar|standalone_blocking|standalone`.
- `pixcode.actor.kind`:`main_agent|subagent|workflow_child|system|tool`.

v2 Operation:

```ts
export const Operation = {
  AgentStep: "agent.step",
  ContextCompaction: "context.compaction",
  SessionTitleGeneration: "session.title_generation",
  GoalTitleGeneration: "goal.title_generation",
  GoalCompletionVerification: "goal.completion_verification",
  WorkspaceGitCommitMessage: "workspace.git_commit_message",
  ToolWebSearch: "tool.web_search",
  ToolWebFetchProcess: "tool.web_fetch.process",
  ToolReadSessionContextExtract: "tool.read_session_context.extract",
  ToolReadSessionContextSynthesize: "tool.read_session_context.synthesize",
  WorkspaceGenerateText: "workspace.generate_text",
  Other: "other",
} as const;
```

Old name migration:

| v1                           | v2                             |
| ---------------------------- | ------------------------------ |
| `sidecar.session_title`      | `session.title_generation`     |
| `sidecar.goal_title`         | `goal.title_generation`        |
| `sidecar.goal_verification`  | `goal.completion_verification` |
| `sidecar.git_commit_message` | `workspace.git_commit_message` |
| `tool.web_fetch`             | `tool.web_fetch.process`       |

Exporter to doublewrite old in compatible windows `pixcode.operation`; The business only uses v2.

### 4.4 Operation fields

Prohibition of arbitrariness `attributes` Map, use a broad Map:

```ts
interface OperationDetailMap {
  "agent.step": Record<string, never>;
  "context.compaction": {
    trigger: "manual" | "auto" | "partial" | "reactive" | "session_memory";
    phase: "standalone_turn" | "pre_request" | "mid_turn" | "reactive";
    outerAttempt: number;
    maxAttempts: number;
    triggeringStepIndex?: number;
    recoveredFromLogicalCallId?: string;
  };
  "session.title_generation": {
    trigger: "first_user_input" | "external_input";
  };
  "goal.title_generation": {
    targetId: string;
  };
  "goal.completion_verification": {
    targetId: string;
    goalIteration: number;
  };
  "workspace.git_commit_message": Record<string, never>;
  "workspace.generate_text": Record<string, never>;
  "tool.web_search": Record<string, never>;
  "tool.web_fetch.process": Record<string, never>;
  "tool.read_session_context.extract": {
    chunkIndex?: number;
  };
  "tool.read_session_context.synthesize": {
    chunkCount?: number;
  };
  other: {
    legacyQuerySource?: string;
  };
}
```

```ts
startOperation<O extends OperationName>(
  operation: O,
  details: OperationDetailMap[O],
): OperationScope<O>;
```

This way, the Company cannot misinterpret the Goal field, and dynamic model names, error codes and Attempt serial numbers cannot enter the Operation.

### 4.5 Outcome and Error

There are different legal consequences for the different nodes:

```ts
type TurnOutcome = "success" | "failed" | "cancelled" | "abandoned";
type StepOutcome = "completed" | "discarded" | "failed" | "cancelled" | "abandoned";
type ToolOutcome = "completed" | "failed" | "denied" | "cancelled" | "abandoned";
type CompactionOutcome = "completed" | "failed" | "cancelled" | "abandoned";
type ModelOutcome = "completed" | "error" | "cancelled" | "abandoned";
type CancellationReason = "user" | "abort_signal" | "timeout" | "shutdown" | "superseded";
```

Map:

| Outcome                              | OTel Status |
| ------------------------------------ | ----------- |
| `success` / `completed`              | `OK`        |
| `failed` / `error` / `discarded`     | `ERROR`     |
| `cancelled` / `denied` / `abandoned` | `UNSET`     |

Child Error does not automatically pollute Turn; Turn With authority only. Turn The terminal shall prevail.

```ts
interface SanitizedTelemetryError<TPhase extends string = string> {
  code?: string; // PixCode stable low base number
  type: string; // Exception/normalized type
  message?: string; // Desensitized and truncated operation and maintenance information
  phase?: TPhase;
  retryable?: boolean;
  fingerprint?: string;
}
```

Please narrow down by node and include it in a uniform manner `unhandled` (a) as a packaging bottom, e.g.:

```text
Turn: context_init | hook | compaction | step | finalize | unhandled
Tool: lookup | validation | hook | permission | execute | serialize | unhandled
Model: prepare | connect | response | stream | parse | postprocess | unhandled
```

Model I'm going to be independent again. `providerError`: Provider code/message, HTTP status, request ID, retry-after. Caller Only Original `unknown`; Center Sanitizer Remove Certificate, Header, URL query, visible path and limit length. Default not reported Stack, Prompt, Response, Tool Input/Output.

### 4.6 Node fields

Turn:

```text
P0: number/inputSource/resultType
stepCount / modelCallCount / modelAttemptCount / toolCallCount
modelErrorCount / modelCancelledCount
toolErrorCount / toolDeniedCount / toolCancelledCount
compactionCount / retryRecoveredCount
inputTokens / outputTokens / reasoningTokens / cacheReadTokens / cacheWriteTokens

P1:queueWaitMs/primaryProvider/primaryModel/primaryThoughtLevel/
overflowChildCount
```

Root aggregates are automatically added by Child. `primaryModel` Only take the first one. `agent.step` The actual model, Tool/Compaction/Sidecar Don't overwrite.

Step:

```text
P0: stepId/stepIndex/terminalReason
modelCallCount / modelAttemptCount / toolCallCount / toolErrorCount / token totals

P1: finishReason/outputBytes
```

Tool:

```text
Public: callId/name/outcome/outputBytes/outputTruncated
      totalMs / permissionWaitMs
Command detail: runMs/firstOutputMs/noOutputMs/exitCode/timedOut
                outputBytes / commandName / commandCategory / commandCount / status
Filesystem detail: readMs/writeMs/fileCount/totalBytes/maxFileBytes/workspaceKind
Patch detail: matchMs/hunkCount/matchAttempts, combined with Filesystem detail
P1: permissionDecision
```

Field type uses "Public Life Cycle Fields + Distinction Detail" to prohibit the continued use of flat-tangular performance bags in all fields that are optional:

```text
ToolExecutionTelemetry
  ├─ totalMs / permissionWaitMs
  └─ detail (optional; do not fill in the Tool without exclusive facts)
      ├─ command { command }
      ├─ filesystem { filesystem }
      └─ patch { filesystem, patch }
```

`exitCode` Only for Comand detail; Non-command tools such as Read, Write and others cannot fill out exit codes on the typosphere. Far Save Only `pixcode.tool.command.exit_code`, no longer output generic `pixcode.tool.exit_code`.

`Tool outcome` and `Command status` It's two semantics. Tool Handler Normal Return Structured `BashOutput` ♪ Tool outcome ♪ `completed`; Even if Bash's exit code is not zero, Comand status will be `failed`. Therefore:

- Tool Frame Reliability By `pixcode.outcome` Statistics.
- Bash subprocess reliability by `pixcode.tool.command.status` Statistics.
- Bash exit code distribution denominator only contains `command.exitCode` Known call.
- The non-zero exit should not be changed to Tool Span Error in order to bring the two success maps into line.

Model Call with Attempt:

```text
Call = generateText/streamText once, can contain multiple Adapter Retry
Attempt = a real Provider HTTP/SSE request
```

Call exclusive:

```text
logicalCallId / callCause / previousLogicalCallId
attemptCount / hadError / recoveredAfterRetry
```

Attempt for:

```text
requestId / providerRequestId / attemptNumber / maxAttempts
attemptCause / previousRequestId / retryDelayMs / retryAfterMs
TTFT / streamIdle / streamStall
```

Every one Call/Attempt Re-enact v1 stabilized model facts:

```text
providerId / providerKind
providerOrigin / providerRoute / providerEndpointFingerprint
requestedModel / responseModel / reasoning
transport / streaming
inputTokens / outputTokens / reasoningTokens
cacheReadTokens / cacheWriteTokens / cacheObservation
```

`reasoning` For strict structure: `capability / state / controlType / requestedLevel / effectiveLevel / effectiveBudgetTokens`. Public Schema No supplier origin `thinking` (a) Name; Adapter is responsible from the end. Provider Options parsing.

`providerId` Mark user configured Provider Examples:`providerKind` Identification agreements/producer types; `providerRoute` It's after cleaning, Base. URL Path, query never stays. Endpoint Purge, Cache and SHA-256 Fingerprints continue to be reused v1 and are not double-counted on the Trace layer.

`rid` Map OnlyPhysical `requestId`, Turn/Step Do not set.

### 4.7 Field Naming

Internal TypeScript:

```text
camelCase; Id / Ms / Bytes / Tokens explicit suffix; nested domain objects
```

Exporter only maps external fields:

```text
Standard fields:
gen_ai.operation.name
gen_ai.provider.name
gen_ai.request.model / gen_ai.response.model
gen_ai.conversation.id / gen_ai.agent.name
gen_ai.tool.name / gen_ai.tool.call.id
gen_ai.usage.input_tokens / gen_ai.usage.output_tokens
gen_ai.usage.cache_read.input_tokens
gen_ai.usage.reasoning.output_tokens
server.address
error.type / error.message

PixCode extension:
pixcode.telemetry.schema_version
pixcode.span.type
pixcode.operation.name
pixcode.execution.kind
pixcode.actor.kind
pixcode.session_id / pixcode.turn_id
pixcode.agent.step_id / pixcode.agent.step_index
pixcode.model.logical_call_id
pixcode.model.provider.id / pixcode.model.provider.route
pixcode.error.code / pixcode.error.phase
pixcode.tool.command.name / pixcode.tool.command.category / pixcode.tool.command.status
```

To Compatibility Existing ARMS Query, Exporter can continue to generate read-only aliases:

```text
uid = userIdHash
sid = sessionId
rid = Physical Attempt requestId
```

All three by Resources, Scope or Model Runner produces these parameters that do not exist in the business interface.

`userIdHash` It is a pseudonym for cross-equipment association, not anonymous data: low entropy accounts may still be extrapolated by dictionaries. `deviceMid/sessionId/turnId/requestId` Also belong to the associated identifier. They're allowed to report, but they have to rely on it. ARMS Side access controls, retention cycles and audits; Could not close temporary folder:%s

Business code does not appear `"pixcode.*"` String. Exporter uses exhaustive mapping tests; The Otel agreement does not require changes to the business call point.

## 5. Site interfaces

### 5.1 Injection and Context

Bootstrap Create CLI Class Runtme, with narrow Port injection:

```text
AgentRuntime -------> AgentExecutionTelemetryPort
ToolExecutor -------> AgentExecutionTelemetryPort
AiSdkModelAdapter --> ModelTelemetryPort
```

Share the same Spope Storage and TracerProvider behind. App only injects Endpoint, Headers, Identity and Versions. Standalone CLI Use the same Bootstream self-initiation.

Telemetry uses independent:

```ts
AsyncLocalStorage<AgentTelemetryScopeContext>;
```

Do Not Expand Existing `TraceContext` because the latter is used in logs, SessionEvent and protocols and may be copied or sequenced; Otel Spope only exists at present CLI Process. Remote replay/snapshot/hydration Do not carry Active Span.

Scope Context only save opacity Scope Ref, Scope Kind, ancestral and default Model Operation. Parallel Tool Runs on its own `scope.run()` , with no context.

Facade and Bottom Port must be separated:

```text
Business/Field Code
    -> RuntimeTelemetryFacade
         ├── Read sessionId / queryId / turnId from the current TraceContext
         ├── Extract stepId / toolCallId from ready-made Message / ToolCall domain objects
         ├── Map domain results to legal Terminal
         └── Call AgentExecutionTelemetryPort
                  -> Scope / Recorder / OTel
```

Operations cannot report `AgentExecutionTelemetryPort`. Only Facade and Adapter Information can construct standardized ID, parent quotes and run-time facts. This allows the bottom Contracts to remain pure and avoid placing `sessionId`,`turnId`,`provider` The phrases are scattered to the operational call point.

### 5.2 Operations Facade and Internal Port

Business Facade only exposes the life cycle of the centre:

```ts
interface RuntimeTelemetryFacade {
  turn(): TurnScope;
  step(message: AssistantMessage): StepScope;
  tool(call: ExecutableToolCall): ToolScope;
  compaction(intent: CompactionIntent): CompactionScope;
  detached<O extends DetachedOperationName>(
    operation: O,
    details: OperationDetailMap[O],
    causation?: TelemetryLink,
  ): OperationScope<O>;
  captureLink(): TelemetryLink | undefined;
}
```

Here. `AssistantMessage`,`ExecutableToolCall` It's an original domain object of the call point, not for the new Telemetry DTO. Inside Facade, Extractor is responsible for accessing ID; Business can't pass a free string on. `stepId` or `toolCallId`.

Recorder Port in Contractors is the details of Facade's realization:

```ts
interface AgentExecutionTelemetryPort {
  startTurn(input: NormalizedAgentTurnStart): TurnScope;
  startStep(input: NormalizedAgentStepStart): StepScope;
  startTool(input: NormalizedToolStart): ToolScope;
  startCompaction(input: NormalizedOperationStart<"context.compaction">): CompactionScope;
  startDetachedOperation<O extends DetachedOperationName>(
    input: NormalizedDetachedOperationStart<O>,
  ): OperationScope<O>;
}

interface TelemetryScope<TTerminal, TErrorPhase extends string> {
  run<T>(fn: () => T): T;
  end(terminal: TTerminal): void;
  fail(error: unknown, phase: TErrorPhase): void;
  cancel(reason: CancellationReason): void;
  link(): TelemetryLink;
}
```

All metinal methods are synchronized, no errors, tarts, etc. (a) The first final entry into force; Repeats terminal P0 ignores, P1 adds Health Center. `run()` Responsible for establishing ALS, and automatically when unprocessed abnormally eject `fail(error, "unhandled")`; The field level is still normal. When returning normally but not conclusively, Spope mark first. `abandoned`, avoid leaking the active Span; Corresponds to Health Counter being also completed at P1. Noop maintains the same synonym as Enabled.

### 5.3 Turn, Step, Tool

Turn Authority entry:

```ts
const scope = telemetry.turn();

return scope.run(async () => {
  try {
    const result = await executeTurnBody();
    scope.end(turnTerminalFromResult(result));
    return result;
  } catch (error) {
    scope.fail(error, currentTurnPhase());
    throw error;
  }
});
```

Step only calls the original domain of the call point:

```ts
const scope = telemetry.step(assistantMessage);

return scope.run(async () => {
  const result = await executeStepBody();
  scope.end(stepTerminalFromResult(result));
  return result;
});
```

Facade extracts from Message `stepId`; Bottom `startStep` Automatically. Turn Distribution `stepIndex`. No, I don't. Turn Handle, put it in. `RegularTurnLoopState` No, I don't. Model/Tool Parameter layers pass through.

Tool, pick up at the Execuator Center, Handler zero change:

```ts
const scope = telemetry.tool(canonicalToolCall);

return scope.run(async () => {
  try {
    const result = await executeExistingToolFlow();
    scope.end(toolTerminalFromResult(result));
    return result;
  } catch (error) {
    if (signal?.aborted) {
      scope.cancel("abort_signal");
    } else {
      scope.fail(error, toolErrorPhase(error));
    }
    throw error;
  }
});
```

Permission, Validation, Handler, Serialization, Post Hook are all in the same Spope. Executor ' s border must be marked and cancelled, and the business anomaly must be dropped again as it is; Bottom `run()` It's... `fail("unhandled")` It is not a substitute for the area error phase classification as a last line of defence only when the omission is injected to achieve the end.

### 5.4 Model Call Intent

Do not write when the only default for Scope is:

```ts
await modelPort.streamText({ model, messages, tools });
```

Tool has several LLM For purposes, only those declared:

```ts
await modelPort.generateText({
  model,
  messages,
  modelCall: {
    operation: Operation.ToolReadSessionContextExtract,
  },
});
```

Public `ModelCallIntent` \_Other Organiser

```text
actorKind / IDs / parentKey / spanId
provider / model / thinking
duration / usage / error
```

Adapter Retry is completely automatic. Core Layer Fallback uses controlled Call Chain:

```ts
const calls = modelTelemetry.createCallChain({
  operation: Operation.ContextCompaction,
});

await modelPort.streamText({
  ...request,
  modelCall: calls.initial(),
});

await modelPort.generateText({
  ...request,
  modelCall: calls.next({
    cause: "transport_fallback",
    reason: "pre_commit_stream_failure",
  }),
});
```

Call Chain Generation `logicalCallId` / `previousLogicalCallId`; Business does not copy ID manually. Cause/Reason It's controlled. It's not accepted. Provider Original message.

### 5.5 Detached Operation

Link:

```ts
const causation = telemetry.captureLink();

void schedule(async () => {
  const scope = telemetry.detached(
    Operation.SessionTitleGeneration,
    { trigger: "first_user_input" },
    causation,
  );

  await scope.run(async () => {
    const result = await generateSessionTitle();
    scope.end(titleTerminalFromResult(result));
  });
});
```

Detached API Force Root to create, not inherit the current ALS Parent, avoid. Fire-and-forget Occasionally hangin' in Turn. Subagent/Workflow And only one at the Spawn border. `TelemetryLink`.

### 5.6 Error Prevention List

| Risk                          | Line of defense.                            |
| ----------------------------- | ------------------------------------------- |
| Error spell on Operation      | constant UNion                              |
| Earmarked Field Error         | `OperationDetailMap`                        |
| Parent's wrong                | Fixed Parent Policy                         |
| UID/Session/Turn Leak Fill    | Scope/Resource Auto-inheritance             |
| Provider/Model It's not true. | Adapter final value                         |
| Retry Leak                    | Runner Status AutoAttempt                   |
| Duration miscalculation       | Spope, bring your own clock.                |
| Error leaks                   | Centre Sanitizer                            |
| Span Repeat End               | Final validity                              |
| New LLM Leak Category         | Scope -> legacy -> `other` Call the police. |
| Replay Repeat                 | Implementation only CLI Hold Runtme         |

## Runtime and Export

v1 Create short while the Terminal Recod arrives Model Trace. V2 must create a real Active Span:

```text
scope.start
    -> tracer.startSpan
    -> registry[scopeRef] = Span + SpanContext + aggregates

child.start
    -> resolve parent context
    -> tracer.startSpan(parentContext)

scope.end
    -> set typed attributes/status
    -> span.end
    -> retain immutable SpanContext in short Link Cache
```

Parent was identified when Child was created, so it was not influenced by 5 seconds of the Batch or the TransBatch.

Model Adapter starts with the current Spope. Existing `ModelNetworkStatusEvent` It's not like it's going to be a big deal.

```text
model_request_started -> start Call (first time) + Attempt
retry/failed          -> end Attempt error
next started          -> next Attempt under same Call
terminal -> end Attempt + Call + update parent summary
```

Suggested ceiling:

```text
active turns 256
active spans 2,000
idle TTL 30 min
completed Link cache 30 min
detail children / turn 200
```

Parent retreats from legitimate ancestors when they are missing; Still missing is the creation of Orphan Root, a record. `pixcode.telemetry.parent_resolution=orphan` And Health Counter, never block business.

Only one is left in production. `TracerProvider + BatchSpanProcessor + OTLPTraceExporter` Network Owner. The existing custom Queue allows you to keep the Terminal Fact compatible during migration, but is no longer responsible for constructing paternity and avoiding double Queue.

## Performance, migration and acceptance

Hot Path only allowed ALS/Map Finds, clocks, counting and span memory operations; Ban Network, Flush, History Scanning, Payload Copy, Full JSON Repeat. URL Purge and Stack Capture.

Tool Trace only `ToolExecutionTelemetry` A fixed white list field for each detail. Especially against the use of `commandHash` Arbitrary `perf.*` Expand field or whole object to Attribute; This controls the size of the network and avoids the unexpected uploading of fields that will be added to the local diagnosis of Schema.

Span only Turn/Step/Tool/Compaction/Call/Attempt Growth, no matter what. Token/Chunk Growth. Keep more than 200 Decail Child Turn/Step I'll only add up. `overflowChildCount` And mark the cut.

Implementation order:

1. Schema, Operation Registry, Scope/Memory/Noop Backend.
2. Turn/Step/Tool/Compaction + Model Parent.
3. Title, Goal Verification, Workspace Purpose, Subagent/Workflow Link.
4. ARMS Greyscale, board and old link reconciliation.
5. Repo Wiki and `admin.model_probe` Overwrite.

The following must be verified:

- Full Turn - Step-Call-- Attempt paternity.
- Parallel Tool is brother, ALS No strings. Spope.
- Command Skip Step Hang Turn.
- Detached only Link, no Parent.
- Retry, Fallback, Discard, Cancel, and after recovery, Turn The results were correct.
- All known CLI LLM Neither. `other`.
- Prompt, Response, Tool Payload cannot enter the Record type.
- ARMS Down/Queue It doesn't matter. Agent, memory bounds.
- Enabled/Disabled CPU, RSS, gzip bytes and requests have real baselines.

## 8. Accessibility and reference

- Turn:`apps/pixcode-cli/packages/core/src/runtime/methods/turn.ts`
- Step:`apps/pixcode-cli/packages/core/src/runtime/methods/turn-model-step.ts`
- Tool:`apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
- Compaction:`apps/pixcode-cli/packages/core/src/runtime/methods/compact-active.ts`
- Title:`apps/pixcode-cli/packages/core/src/runtime/methods/title-generation-sidecar.ts`
- Goal Verification:`apps/pixcode-cli/packages/core/src/runtime/methods/target-completion-verification.ts`
- Workspace Generate:`apps/pixcode-cli/packages/core/src/runtime/methods/workspace-generate-text.ts`
- Model Adapter:`apps/pixcode-cli/packages/adapters/src/model/runner.ts`
- Model Status:`apps/pixcode-cli/packages/adapters/src/model/runner-status.ts`
- Current Schema: `apps/pixcode-cli/packages/contracts/src/telemetry/index.ts`
- Agent v2 Schema: `apps/pixcode-cli/packages/contracts/src/telemetry/agent-execution.ts`
- Runtime Facade: `apps/pixcode-cli/packages/core/src/telemetry/runtime-telemetry.ts`
- Agent Scope Runtime: `apps/pixcode-cli/packages/telemetry/src/agent-trace-runtime.ts`
- Current Reader: `apps/pixcode-cli/packages/telemetry/src/model-api-recorder.ts`
- Current Exporter: `apps/pixcode-cli/packages/telemetry/src/otlp-exporter.ts`
- OpenTelemetry Trace API:<https://opentelemetry.io/docs/specs/otel/trace/api/>
- OpenTelemetry GenAI Attributes:<https://opentelemetry.io/docs/specs/semconv/registry/attributes/gen-ai/>
- OpenTelemetry GenAI regulates the repository:<https://github.com/open-telemetry/semantic-conventions-genai>
