# PixCode CLI architecture design v2

## Document positioning

`architecture-v2` is an architecture boundary document, not an interface implementation document.

It retains the valuable module divisions, dependency directions, state principles, and evolution order from `architecture-v1`, but deliberately removes all premature code details. This article can retain candidate variable names, module names, interface names, and event concepts, but does not define field lists, method signatures, enumeration sets, protocol payloads, class implementations, sample code, or database structures.

The reason is simple: the module boundaries of the Coding Agent CLI must be stabilized after repeated feedback from front-line implementers, testers, and real user processes. At this time, the architect should first define the direction, constraints, verification issues and feedback loops instead of hard-coding each port, schema, tool contract, provider capability and storage record in advance.

The goals of this article:

- Clarify system layering and dependency direction.
- Identify which capabilities must converge to the infrastructure boundary.
- Make it clear what core can and cannot rely on.
- Clarify which interfaces are only candidate names and have not yet entered the stable contract.
- Identify the need for detailed design during the implementation phase that is driven by executive feedback.

What this article doesn’t do:

- No writing TypeScript pseudocode.
- Do not write specific fields, methods and parameters.
- Not writing the complete RPC method table.
- Do not write the final schema of provider, tool, storage, and sandbox.
- Do not treat example implementation as an architectural decision.

---

## 1. Overall structure

PixCode CLI is organized into four layers:

- `app/bootstrap`
- `application/core`
- `adapters/infra`
- `contracts/`

### 1.1 Hierarchical responsibilities

`contracts/` is the contracts layer for all cross-boundary interactions. It only carries stable schema, port name, capability description, event semantics, error type and permission meta-information. It does not rely on business implementation, adapter, UI, provider SDK, file system, network or process environment.

`core/` is the business state machine and scheduling layer. It is responsible for domain logic such as session, turn, agent loop, tool lifecycle, permission, compact, rewind, subagent, mailbox, memory, hooks, mode, etc. core only expresses intentions and does not directly touch the outside world.

`adapters/` is the external I/O implementation layer. It is responsible for specific side effects such as file system, subprocess, network, SQLite, artifact, provider, MCP, PixCode app-server, config loader, logger, metrics, sandbox, etc. All adapters must expose capabilities through contracts.

`bootstrap/` is the composition layer and entry layer. It is responsible for the startup, dependency assembly, rendering, exit codes and process boundaries of CLI, TUI, server, SDK and other entrances. It is the only place where core and adapter are allowed to be assembled together.

### 1.2 Detailed description of hierarchical responsibilities

#### contracts/

**Responsibilities**:
- Define port interfaces for all cross-border interactions
- Define session event types and semantics
- Define error types and error codes
- Define the capability description of provider/tool
- Does not carry any business logic or implementation details

**Internal Structure**:
```
contracts/src/
├── interfaces/ # Port interface definition
├── events/ # Event types and semantics
├── errors/ # Error type and error code
└── capabilities/ # Capability description
```

#### core/

**Responsibilities**:
-Business state machine implementation
- agent loop driver
- turn scheduling and state transfer
- session management
- Arrangement of tools, providers and permissions
- No direct calls to external I/O

**Internal Structure**:
```
core/
├── src/
│ ├── agent/ # AgentRuntime - core scheduler
│ ├── session/ # Session management
│   ├── tool/        # ToolSystem
│   ├── permission/  # PermissionService
│ ├── provider/ # Provider arrangement
│   ├── hooks/       # HookRunner
│   ├── subagent/    # SubagentRuntime + Mailbox
│   ├── state/       # Compact + Rewind
│   ├── memory/      # MemoryPipeline
│   └── sandbox/    # SandboxPort
```

#### adapters/

**Responsibilities**:
- Implement the port interface defined by contracts
- Handles all external I/O side effects
- Specific implementation of file system, sub-process, HTTP, SQLite, etc.
- provider SDK adaptation

**Internal Structure**:
```
adapters/
├── storage/ # SQLite, File and other storage implementations
├── fs/ # file system
├── exec/ # Child process execution
├── http/ # HTTP client
└── provider/ # Model adapter
```

#### bootstrap/

**Responsibilities**:
- composition root
- Dependency injection configuration
- Assembly of each layer
- Application startup and exit

---

### 1.3 Dependence direction

Allowed compilation dependency directions:

- `bootstrap` can depend on `contracts`, `core`, `adapters`, `cli`, `tui`.
- `core` only depends on `contracts`.
- `adapters` only depends on `contracts`.
- `contracts` does not depend on any upper layer.

Prohibited dependency directions:

- core depends on adapters.
- core depends on provider SDK.
- core depends on SQLite, file system, network, subprocess, `process.env`.
- adapters depend on core.
- contracts depend on core, adapters or bootstrap.

The runtime can reversely call the adapter capability through dependency injection, but the compilation dependency must remain one-way.

### 1.4 Startup Principles

The startup process only retains the architectural sequence and does not fix the implementation details:

1. The entry layer parses the minimum startup information and creates a top-level execution context.
2. The configuration system combines default values, user configuration, project configuration, environment variables, and CLI parameters with clear priorities. The start and stop switches of skills and commands (`skillOverrides`, `commandOverrides`) are merged by path: the user and the project each deactivate one skill, and both are deactivated. For the merging rules of other nested objects, see [Configuring merge inventory issues](../../../../../docs/issues/config-merge-legacy/01-nested-fields-replaced-by-higher-layer.md).
3. All project-owned environment variables use the `PIXCODE_` prefix.
4. Bootstrap creates basic adapters and injects them into core.
5. Storage performs necessary initialization and migration.
6. The core restores or creates the session and generates projection through event replay.
7. UI, CLI, SDK or server subscription status changes.
8. Each round of user input is advanced through session events instead of implicit memory state.

### 1.5 CLI/TUI default entry contract

When oriented to human interaction, `pixcode` without commands and parameters should default to the local TUI instead of printing help. `pixcode tui` is an explicit alias for the same entry; `pixcode --prompt <text>` continues as a script-friendly one-turn non-interactive entry.

TUI occupies the entire terminal screen by default, leaving an input box at the bottom and pressing Enter to submit the current question; user messages and agent replies are displayed in chronological order at the top. TUI is only responsible for input collection, layout rendering, status prompts and exit cleanup, and does not directly hold the internal implementation of provider, tool, permission or event store.

In TUI mode, the entry layer must take over raw `process.stderr` before loading bootstrap, provider, storage and other modules that may produce process-level diagnostic output. Raw `stderr` must not be written directly to the terminal during a normal TUI session to avoid Node runtime warnings, adapter warnings, or background diagnostics from corrupting the full-screen interface; these outputs should first go into the TUI diagnostic buffer or controlled logs. Controlled errors such as entry layer, parameter parsing, and TUI startup failure can be written back to the terminal through explicit passthrough to avoid silencing real errors, but raw warnings during startup must not be directly flushed back to the user interface. The non-TUI CLI mode continues to maintain the Unix-style I/O contract: results are written to `stdout`, and diagnostics and errors are written to `stderr`; the entry layer can only filter Node runtime warnings that have been clearly attributed and will not change the results of user operations, such as the experimental SQLite prompt printed when Node 24+ loads `node:sqlite`, and cannot silence all `stderr`.

When TUI submits an issue, it enters bootstrap/core through a restricted callback injected by the portal layer. This callback is responsible for creating or reusing the session, passing the same trace chain, executing the turn, and returning the final reply to TUI rendering; subsequent submissions within the same runtime must reuse the session-level message history instead of reconstructing the context in each round. This ensures multiple rounds of local agent CLI interaction experience while still maintaining a clear boundary between the UI and the business state machine.

---

## 2. Warehouse structure

```
packages/
├── contracts/ #Protocol layer - port, event, error, capability definition
│   ├── src/
│   │   ├── interfaces/
│   │   ├── events/
│   │   ├── errors/
│   │   └── capabilities/
│   └── package.json
│
├── core/ # Core business layer - agent runtime, session, tool, etc.
│   ├── src/
│   │   ├── agent/
│   │   ├── session/
│   │   ├── tool/
│   │   ├── permission/
│   │   └── ...
│   └── package.json
│
├── adapters/ # Adapter layer - external I/O implementation
│   ├── src/
│   │   ├── storage/
│   │   ├── fs/
│   │   ├── exec/
│   │   ├── http/
│   │   └── provider/
│   └── package.json
│
├── bootstrap/ # Combination layer - dependency assembly and startup
│   ├── src/
│   └── package.json
│
├── cli/ # CLI entry
├── tui/ # TUI entrance
├── shared-types/ # Shared types
└── swift-bridge/ # Swift bridge (not moving)
```

---

## 3. Interface maturity

v2 introduces interface maturity instead of defining all interfaces at once.

### 3.1 Maturity Stratification

`L0 Concept`: Only confirm domain concepts and boundaries. For example `ToolRuntime`, `ProviderAdapter`, `SessionEventStore`.

`L1 Candidate Contract`: Candidate interface names, responsibilities and constraints appear, but fields, methods and error forms are not promised to be stable.

`L2 Executable Contract`: After the first round of implementation verification, the runtime schema, error types, permission metainformation, timeout and cancellation semantics have been completed.

`L3 Stable Contract`: After verification of real tools, providers, session recovery, cross-platform testing and failure paths, enter the stable API.

### 3.2 Feedback closed loop

The implementation of each key contract must go through:

1. Architecture presents boundaries and invariants.
2. The executor does the minimum implementation or spike.
3. Document the details that are forced to leak in the implementation, the repeated adaptation logic and the paths that are difficult to test.
4. The architecture adjusts the contract based on feedback.
5. Complete the schema, error types, tests and observation points.
6. Then decide whether to increase maturity.

### 3.3 Interfaces that cannot be stabilized in advance

The following contracts cannot have hard-coded details in v2:

- `Tool`
- `ToolRegistry`
- `ToolRuntime`
- `ProviderAdapter`
- `ProviderCapabilities`
- `ModelCapabilities`
- `FileSystemPort`
- `FileWriteAdapter`
- `ExecutionPort`
- `HttpClient`
- `SandboxPort`
- `PermissionPort`
- `SessionEventStore`
- `ArtifactStore`
- `MemoryPort`
- `Transport`
- `McpAdapter`
- `AppServerTransport`

These names may appear as candidate boundaries, but fields, methods, schemas, and error shapes must be confirmed after individual design and implementation feedback.

---

## 4. Application layer communication architecture

There needs to be a clear protocol boundary between the core logic and the interaction layer, supporting local direct connection and remote proxy forms.

### 4.1 Local mode

CLI and TUI can run in the same process as core in local mode. The interaction layer does not directly read and write core's internal objects, but submits commands, subscribes to events and reads projections through a unified transport boundary.

Candidate naming:

- `Transport`
- `LocalTransport`
- `AgentCore`
- `ServerNotification`

These names represent directions only and do not represent the final interface signature.

### 4.2 Remote mode

Remote mode serves SDK integration, remote TUI, background server or multi-process scenarios. The remote protocol needs to support request response, server push, cancellation, error normalization, trace propagation and permission interaction.

Candidate naming:

- `WebSocketTransport`
- `JsonRpcServer`
- `RpcRequest`
- `RpcResponse`

v2 does not define a specific RPC method table. RPC methods must be precipitated from the real CLI/TUI/SDK operation flow, rather than enumerated in one go from the schema document.

### 4.3 Communication Principles

- The UI subscribes to the event stream or projection, but does not subscribe to core internal objects.
- Remote protocols carry trace context.
- Large content should not be directly stuffed into protocol messages. References should be returned after entering artifact/storage.
- Protocol errors must be reliably identified by UI, logs, and automated tests.
- Local and remote modes try to reuse the same set of domain commands and event semantics.

---

## 5. Horizontal ability

Horizontal capabilities must prioritize design boundaries because they cut across all modules.

### 5.1 Logger and Trace

Logs and traces are first-class basic capabilities. Every session, turn, message, tool call, provider request, permission, subagent, storage operation and external I/O should belong to the same top-level `traceId`.

For detailed contracts, see [logging.md](./logging.md).

Candidate naming:

- `Logger`
- `TraceContext`
- `ExecutionContext`

Design constraints:

- The trace must be propagated across asynchronous tasks.
- The trace must be able to propagate across processes or remote protocols.
- Logs must not reveal keys, tokens, private data or complete user content by default.
- Both adapter and core service must receive context instead of temporarily generating irrelevant traces.

### 5.2 Config

Configuration is an explicit hierarchical system, not scattered environment variable reads.

Configuration priorities should be kept clear, covering at least:

- system default
- user config
- project config
- session config
- environment
- CLI arguments

Design constraints:

- All self-owned environment variables use the `PIXCODE_` prefix.
- Security related configurations need to be able to trace the source.
- core does not read environment variables directly.
- Differences such as provider, model, tool, sandbox, etc. should not all be stuffed into the basic configuration.
- Configuration subscriptions should be scoped and should not become global broadcasts.

Candidate naming:

- `ConfigPort`
- `RuntimeConfig`
- `ConfigStorage`

### 5.3 Storage

Storage needs to differentiate between facts, views, and bulk content.

Storage tiering:

- `EventStore`: session truth, append-only.
- `Projection`: Rebuildable query view.
- `ArtifactStore`: Large volume results, attachments, model flow fragments, tool output references.
- `ConfigStorage`: configuration persistence.
- `MemoryStore`: long-term memory across sessions.

Design constraints:

- session event is the source of truth.
- The projection can be discarded and rebuilt after it is damaged.
- Large tool results do not directly refill the model context.
- The storage adapter must handle migration, concurrency, corruption recovery, and structured errors.
- The specific database table structure is not defined in v2.

Candidate naming:

- `SessionEventStore`
- `ProjectionStorage`
- `ArtifactStore`
- `MemoryStore`

### 5.4 Feature Gate

The local feature gate is used by default. The remote feature flag can only be an optional adapter and cannot be a P0 startup path.

Design constraints:

- The CLI can still be launched when the network is unavailable.
- The remote gate must have local fallback and kill switch.
- Feature judgment needs to be testable and traceable.
- Details such as remote services, proxies, custom certificates, etc. are converged to the network adapter.

Candidate naming:

- `FeatureGate`

### 5.5 i18n

i18n is used for UI copywriting, error prompts, and user-visible messages. It should not turn business errors into plain strings.

Design constraints:

- Error types and error codes should be stabilized first and then localized.
- core can rely on message keys, but cannot rely on UI rendering.
- Support at least Chinese and English.
- fallback rules must be clear.

Candidate naming:

- `I18n`
- `MessageKey`
- `Locale`

### 5.6 Network

All network access converges to a unified network boundary, and the underlying network API cannot be directly called in the business module.

Design constraints:

- Supports timeouts, cancellation, retries, backoffs, proxies, custom certificates and error normalization.
- trace context must be propagated.
- Provider, MCP, remote feature gate, web fetch, etc. all use the same type of network adapter.
- Network errors cannot be determined by text alone.

Candidate naming:

- `HttpClient`
- `RequestOptions`

---

## 6. Core layer module

core is a business state machine. It only relies on contracts and does not directly do external I/O.

### 6.1 Agent Runtime

Agent Runtime is the core scheduler, responsible for receiving input, advancing turns, calling providers, scheduling tools, handling cancellations, resuming sessions, and generating events. It does not carry specific business logic, but orchestrates various subsystems.

Design constraints:

- Any state advancement must first form a session event.
- Memory state is just projection or runtime cache, not truth.
- Model flows, tool calls, permission requests, errors and cancellations are all eventized.
- Crash recovery relies on event replay.
- rewind does not delete the history, but appends new state changes.

Candidate naming:

- `AgentRuntime`
- `SessionService`
- `EventReducer`
- `SessionProjection`
- `ConversationView`
- `ToolCallView`
- `PendingPermissionView`

### 6.2 Session Event

Session Event is the source of truth for the system, but v2 does not define specific event fields and full event enumeration.

Event semantics need to be covered:

- session life cycle
- turn life cycle
- message life cycle
- model request and streaming
- tool call life cycle
- permission request and resolution
- checkpoint, snapshot, compact, rewind
- artifact life cycle
- subagent and mailbox
- error, cancel, interrupt

Design constraints:

- Events must have a propagable context.
- Events must be durable, replayable, and migratory.
- Event payload requires runtime schema.
- Event version upgrade requires compatibility policy.

Candidate naming:

- `SessionEvent`
- `SessionEventType`

### 6.3 Tool System

Tool System is responsible for turning model intentions into approvable, auditable, cancelable, and recoverable external actions.

v2 only retains tool boundaries and does not define tool interface details.

Design constraints:

- Each tool must declare input schema, output schema, read-onlyness, destructibility, concurrency safety, timeouts, cancellation semantics, permission requirements, maximum output size, and side effect scope.
- Tools with side effects need to declare idempotence and recovery strategies as much as possible.
- When the tool output is too large, it goes into artifact/storage and only the summary and reference are returned.
- The tool runtime should not bypass permission, trace, audit and adapter contracts.
- Tools exposed by MCP, plugin, and subagent must also undergo unified capability and schema verification.

Candidate naming:

- `Tool`
- `ToolRegistry`
- `ToolRuntime`
- `ToolResult`
- `ToolContext`

First batch of tool directions:

- File reading and retrieval
- File writing and editing
- Child process execution
- web search and crawling
- todo/task class internal tools

The specific tool contract will be designed separately.

### 6.4 Provider

Provider is a capability-first model adaptation boundary. core does not read vendor-specific SDKs, private HTTP fields, or model branches.

Design constraints:

- provider/model Capabilities require explicit detection or declaration.
- Tool invocation, structured output, streaming, reasoning, cache, parallel tool, token limit and retry strategy all belong to capability design.
- model config is only responsible for selection and user coverage, and does not carry all behavioral branches.
- Provider errors need to be normalized while preserving the original cause.
- The provider adapter must support trace, cancellation, timeouts, and auditing.

Candidate naming:

- `ProviderAdapter`
- `ProviderCapabilities`
- `ModelCapabilities`
- `ModelPort`

The current basic model capability contract has been removed from `model/README.md` and implemented as `ModelCapability`/catalog
Query interface, adapter default policy and core runtime consumption path. Complete `ProviderCapabilities` stable schema
Still need to be closed, especially provider-level capabilities such as network, cache, parallel tool, and retry budget.

### 6.5 Permission and Mode

Permission is responsible for collaboration mode, approval policy, risk policy and audit policy. It does not directly implement file system, network, or subprocess isolation.

Design constraints:

- Permission judgment must be event-based.
- Auto-approval cannot bypass schema validation, adapter contracts, audit events, or high-risk rules.
- Plan, Build, Yolo, Auto and other modes are permission policy inputs, not if branches scattered everywhere.
- The tool catalog does not change with the mode; the mode only affects the determination after the tool call reaches the permission gate, preventing tools schema changes from damaging the provider cache.
- Sandbox is an independent boundary and can be used in combination with permission, but it cannot be mixed into the same concept.

Current P0 mode semantics:

| Mode | Permission behavior |
| --- | --- |
| `plan` | Allow tools with `readOnly=true` and `destructive=false`; deny workspace/git/system/network writes and other non-read-only tools. |
| `build` | Default mode; read-only tools are allowed directly, tools with side effects, destructive or high-risk tools can enter `ask`, waiting for the subsequent UI/SDK approval link to take over. |
| `yolo` | Skip permission prompts and directly `allow`; still do not skip tool registry, schema/adapter contract, trace and audit. |
| `auto` | Reserved mode, not implemented yet; if configured to runtime, permission is explicitly denied and debuggable reason is written. |

Permission decision must carry `mode`, `toolName`, `riskLevel`, `sideEffectScope`, `decision`, `ruleId` and user-readable `reason`, and record structured debug logs at the tool executor. The log only records the input summary; the `permission_requested` event that requires approval can carry the original input for UI display.

Candidate naming:

- `PermissionPort`
- `PermissionService`
- `PermissionResult`
- `CollaborationMode`
- `ApprovalPolicy`
- `RiskPolicy`

### 6.6 Hooks

Hooks are extension points, not hidden global event buses.

Design constraints:

- Hooks must have clear phase, input, output, timeout, cancellation and error strategies.
- The side effects of hooks must go through the adapter.
- Hooks cannot implicitly modify core internal state.
- Hooks results need to be observable.

Candidate naming:

- `Hook`
- `HookRunner`
- `HookPhase`

### 6.7 Subagent and Mailbox

Subagent and Mailbox are durable lifecycles, not memory maps.

Design constraints:

- spawn, state changes, message delivery, ack, failure, cancellation and recovery must be eventized.
- Mailbox is point-to-point communication and does not introduce the global Event Bus.
- Messages require capacity limits, expiration policies, duplicate delivery protection and failure propagation.
- The child agent inherits the trace, workspace scope, and permission policies of the parent agent, but permission requests still need to be explicitly evented.
- spawn guard must prevent recursion from getting out of control.

Candidate naming:

- `SubagentRuntime`
- `SubagentRecord`
- `SubagentPolicy`
- `Mailbox`
- `InterAgentMessage`

The specific lifecycle, backpressure and recovery strategies will be designed separately.

### 6.8 Compact and Rewind

Compact manages compression of the current session context. Rewind manages rollback semantics. The two share session state, but are not identical.

Design constraints:

- compact boundary is an auditable state, not a pure memory mark.
- rewind cannot physically delete history.
- Prompt builds need to understand compacted context boundaries.
- compact, snapshot and rewind must be coordinated with event store, projection and artifact.

Candidate naming:

- `CompactBoundary`
- `RewindPoint`
- `SessionStateManager`

The specific boundary field and recovery strategy will be designed separately.

### 6.9 Memory

Memory is a cross-session long-term memory system. It is different from Compact.

Design constraints:

- Compact is single session context compression.
- Memory is for cross-session knowledge extraction, retrieval, merging and expiration.
- Memory extraction must be closeable, observable, and traceable to source.
- memory cannot reveal private or sensitive content by default.
- Memory injection prompt requires clear priority and token budget.

Candidate naming:

- `MemoryPort`
- `MemoryPipeline`
- `MemoryEntry`
- `MemorySource`

The specific extraction strategy, confidence level, expiration strategy and merging strategy will be designed separately.

### 6.10 Skill

Skill is a domain concept understandable by the core, but the loading source belongs to the adapter.

For implementation-level planning, see [Skill Integration Plan](./skill.md).

Design constraints:

- Skill triggers, instructions, and dependencies require schema.
- Skill loading cannot directly bring file system details into core.
- The relationship between skill and tool, MCP, and plugin needs to be closed through capability declaration.

Candidate naming:

- `Skill`
- `SkillLoader`
- `SkillTrigger`

### 6.11 Sandbox

Sandbox is an independent port and is not merged with Permission.

Design constraints:

- Sandbox provides execution isolation or policy enhancement.
- permission determines whether to allow, and sandbox determines how to isolate or restrict.
- Sandbox errors need to be structured and preserve the underlying cause.
- Sandbox capabilities may vary across platforms and must be detectable.

Candidate naming:

- `SandboxPort`
- `SandboxPolicy`

### 6.12 File Watcher

File Watcher is a prompt mechanism, not a correctness mechanism.

Design constraints:

- watcher is used to remind session users or external processes that files have been modified.
- watcher events cannot replace check before writing.
- File write correctness is the responsibility of the file write adapter's rereads, revision/hash, locks, and structural errors.
- Cross-platform differences in watchers are handled by the adapter.

Candidate naming:

- `FileWatcher`
- `FileChangeEvent`
- `FileReadState`

---

## 7. External I/O boundaries

All external side effects must be converged into the adapter and cannot be scattered in the business module.

### 7.1 File system

File system capabilities must be exposed through unified ports and adapters.

Design constraints:

- Path handling uses Node's standard cross-platform capabilities.
- No handwritten path separators, absolute path prefixes, temporary directories, or newlines.
- stale write must be processed before writing.
- Atomic writes, permission errors, symlinks, case sensitivity, BOM, newlines, and Windows rename behavior must be incorporated into the adapter contract.

Candidate naming:

- `FileSystemPort`
- `FileWriteAdapter`

### 7.2 Child process

Subprocess execution must go through the unified execution adapter.

Design constraints:

- Prefer using parameter array form.
- Avoid shell string concatenation.
- Account for Windows `.cmd`, `.exe`, white space paths, environment variable case and shell differences.
- Supports timeout, cancellation, output truncation, streaming output, exit code normalization and permission auditing.

Candidate naming:

- `ExecutionPort`

### 7.3 Network

Network capabilities are unified into the `HttpClient` class boundary. provider, MCP, web fetch, remote config, and telemetry do not individually create network behavior.

### 7.4 Artifact

Artifacts are used to host large results, attachments, downloaded files, model flow fragments, tool output, and traceable references.

Design constraints:

- The model context only receives summaries and references.
- Artifacts require hash, origin, scope and lifecycle.
- The physical structure of artifact storage is not defined in v2.

---

## 8. Multiple Session Parallel Execution

PixCode CLI needs to treat session, message, tool call, permission, checkpoint, queue and pending status as first-class objects.

### 8.1 Session isolation

Each session has independent event stream, projection, file read baseline, pending permission and runtime status.

Design constraints:

- No memory truth is shared between sessions.
- Inter-session communication only passes hints or requests.
- Access to shared resources must be coordinated through an adapter or manager.
- Fork, resume, rollback and concurrent sessions must keep traces.

Candidate naming:

- `SessionManager`
- `SharedStateHandle`
- `SessionMailbox`

### 8.2 Write conflict

Write conflicts are P0/P1 level problems and cannot be fixed until later.

Design constraints:

- Deny stale write by default and do not automatically merge three parties.
- Read records a sufficient file baseline; truncated reads do not authorize full file writes.
- Edit, Write, Patch reread the current file and verify it before writing.
- per-path lock only solves interleaving within this process, not the basis for cross-process correctness.
- Modifications by users, IDEs, formatters, and other processes must be discovered through read-before-write.

### 8.3 Watcher and concurrency

watcher only provides contextual hints. True concurrency safety is shared by the file write adapter and session event state.

---

## 9. Error handling and observability

Errors are first-class design objects.

Design constraints:

- The lower layer throws structured errors upward by default.
- Caught only when recovery, retry, downgrade, supplementary context, or formatting at CLI boundaries are possible.
- Packaging errors must retain the original cause.
- Do not rely on error text to make process judgments.
- The CLI entry layer uniformly outputs user prompts and sets exit codes.
- Tests must cover critical failure paths.

Observability retains entry from version 1:

- model request
- context composition
- token/cost
- tool call
- permission
- external I/O
- queue/backpressure
- retry
- compact/rewind
- provider capability
- session recovery

---

## 10. Implementation sequence

The implementation phase only defines the review order and does not hard-code the interface details.

### Phase 0: Protocol Baseline

Goal: Build a minimal package of contracts, execution context, error model, event semantics and adapter port placeholders.

Key output:

- `contracts/` first edition.
- `TraceContext` and execution context boundaries.
- Error type and error code direction.
- session event semantic scope.
- Basic port name and responsibilities description.

### Phase 1: Bootstrap and basic I/O

Goal: Allow the CLI to be launched under a unified assembly path and converge external I/O to the adapter.

Key output:

- `bootstrap` composition root.
- config loading path.
- logger and trace propagation.
- Event store minimal implementation.
- Minimum available versions of file system, execution, http, artifact adapter.

### Phase 2: Session and Agent Runtime

Goal: Build a recoverable, eventable turn loop.

Key output:

- Minimal closed loop of session create/resume/fork.
- event reducer and projection.
- model streaming eventization.
- tool call lifecycle eventization.
- interrupt, cancel and crash recovery.

### Phase 3: Tool / Provider / File Contract deepening

Goal: Pull out the boundaries that are most likely to leak details and design them separately.

Key output:

- Tool Contract detailed design.
- Provider/Model Capability detailed design; model capability catalog mainline has been implemented, provider level stable schema
  Keep closing.
- FileWriteAdapter detailed design.
- Read/Edit/Write/Bash first tool verification.
- Cross-platform file and subprocess failed path testing.

### Phase 4: Permissions, modes and security boundaries

Goal: Integrate user authorization, automatic mode, risk policy, sandbox and audit into a unified process.

Key output:

- permission event lifecycle.
-collaboration mode.
- approval policy.
- sandbox port spike.
- High Risk Instrument Strategy.

### Phase 5: Advanced State and Concurrency

Goal: Improve complex agent scenarios.

Key output:

-subagent lifecycle.
-durable mailbox.
- compact boundary.
-rewind.
- multi-session.
- file watcher.

### Phase 6: Expansion and Ecology

Goal: Access external extensions while maintaining capabilities and permissions.

Key output:

- hooks.
- skills.
-MCP/PixCode app-server.
- plugin capability.
- metrics and telemetry.
-memory pipeline.

---

## 11. Key design decisions

### 11.1 Core does not depend on Infra

The core must be individually testable. provider, MCP, SQLite, file system, network, and child processes should not leak into the business state machine.

### 11.2 Session Event is Truth

resume, fork, rollback, pending permission, streaming part, tool lifecycle, and crash recovery all rely on event facts. The projection can be reconstructed, the memory object cannot be used as the source of truth.

### 11.3 No need for global Event Bus

The global bus hides dependencies, ordering, and failure propagation. Use explicit mailbox, command, or projection hints for cross-agent or cross-session communication.

### 11.4 Provider Capability First

The provider difference is not just the model name. Tool invocation, structured output, streaming, reasoning, cache, parallel tool, token restrictions and error forms all need to be capable.

### 11.5 Tool Contract must be audit-friendly

tool is more than just a function call. It is a combination of permissions, auditing, cancellation, recovery, output management, and side effect boundaries.

### 11.6 File Watcher is not a lock

watcher can only prompt file changes. Write correctness must be guaranteed by read-before-write, revision/hash, locks, and structured errors.

### 11.7 The architecture defines constraints first and does not define all interfaces in advance.

v2 deliberately does not hardcode fields and methods. The interface should be shaped by implementation feedback, failure paths, cross-platform validation, and access to real tools.

---

## 12. Detailed design to be split

The following must be broken into separate design documents or implementation RFCs. Completed RFCs are retained in this section to prevent subsequent automation from duplicating the same capability as a gap.

Split and implemented:

- Tool Contract: see `tool/README.md` and `tool/*.md`. 2026-05-07 When checking, the public contract, built-in tool declaration, registry projection, executor/scheduler consumption, output schema verification and artifact result budget already have code and test closed loop.
- Provider/Model Capability: see `model/README.md`. When checking on 2026-05-07, `ModelRef`, provider-neutral request/result, `ModelCapability` catalog, adapter default policy, config override projection, AI SDK registry/runner and core runtime model loop already have code and test closed loop; the provider-level network/cache/parallel-tool/retry budget has not yet been promoted to a stable capability schema.

Still to be split:

- Provider Capability stable schema (network/cache/parallel tool/retry budget)
- FileSystem / FileWriteAdapter
- Execution Adapter
- Session Event schema
- EventStore storage schema
- Projection rebuild strategy
- Permission / Mode / Risk Policy
- Sandbox Port
- Subagent / Mailbox lifecycle
- Compact / Rewind
- Memory Pipeline
- Config schema and subscription
- Transport / RPC Protocol
- MCP / PixCode app-server integration
- Metrics / Observability

Every detailed design must contain:

- Targets and non-targets.
- Candidate contract name.
- runtime schema.
- Error type.
- Permissions and side effects scope.
- Timeout, cancellation, retry semantics.
- Cross-platform considerations.
- Minimum implementation plan.
- Implement feedback recording.
- Conditions for promotion to a stable contract.

---

## 13. Current TODO

- [x] Create repo structure (packages/contracts, adapters, bootstrap)
- [x] Confirm that the responsibilities of each layer are written into design
- [x] Agent Loop submodule design (see `loop/architecture.md`)
- [x] Agent Loop implementation plan (see `loop/plan.md`)
- [x] M1: Basic data structure (contracts/interfaces, contracts/events)
- [x] M2: Event and EventReducer
- [x] M3: Turn state machine
- [x] M4: Tool Scheduler
- [x] M5: Agent Runtime skeleton
- [x] Tool Contract RFC (see `tool/README.md` for implementation check)
- [x] Provider / Model Capability RFC basic implementation (see `model/README.md` for implementation verification)
- [ ] Provider Capability stable schema (network/cache/parallel tool/retry budget)
