#Agent Loop Design

## Document positioning

This document defines the core agent loop design of PixCode CLI, as a submodule design of `architecture.md`. Agent loop is the core engine of the entire system, and other modules (tool, provider, permission, etc.) are components that serve it.

---

## 1. Design basics

### 1.1 Core loop

**Core Loop**: `Gather → Act → Verify`

```
User Input → Model Evaluation → Tool Calls or Final Response → Execute Tool → Result Feedback → Repeat
```

**Permission Mode**:
- `default` - Uncovered tools trigger approval
- `acceptEdits` - automatically approve file edits
- `plan` - only generates a plan, not executes it
- `dontAsk` - no prompts, just rules
- `yolo` - skip permission prompt and execute directly
- `auto` - reserved, not implemented yet

**Hook System**:
- `PreToolUse` / `PostToolUse` / `PostToolUseFailure`
- `UserPromptSubmit`, `Stop`, `SubagentStart/Stop`
- `PreCompact`, `PermissionRequest`, `SessionStart/End`

---

### 1.2 Design Patterns

| Schema | Description |
|------|------|
| **Event-driven Loop** | State changes are recorded through events, and the loop is advanced by events |
| **Session/Turn hierarchy** | Session contains multiple Turns, each Turn is a complete request-response |
| **Tool Contract Declaration** | Tools must declare schema, permissions, side effects, timeouts, etc. |
| **Permission independent** | Permission checking and execution are separated, and business logic is not mixed |
| **Event Sourcing** | append-only event store, supports recovery and replay |
| **Port/Adapter separation** | core does not depend on specific implementation |

---

## 2. PixCode Agent Loop design

### 2.1 Core loop

PixCode uses **Event-first Agent Loop**:

```
┌─────────────────────────────────────────────────────────────────┐
│                      Agent Loop                                   │
│                                                                   │
│  ┌─────────┐    ┌──────────────┐    ┌───────────────────────┐  │
│  │  Turn   │───>│ Event        │───>│ State Transition      │  │
│  │  Input  │    │ Creation     │    │ (Reducer)             │  │
│  └─────────┘    └──────────────┘    └───────────────────────┘  │
│                                              │                   │
│                                              ▼                   │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │                     Projection                              ││
│  │  ConversationView | ToolCallView | PendingPermissionView  ││
│  └─────────────────────────────────────────────────────────────┘│
│                                              │                   │
│                                              ▼                   │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐    │
│  │   Provider   │    │    Tool      │    │  Permission  │    │
│  │   (LLM Call) │    │   Runtime    │    │    Service   │    │
│  └──────────────┘    └──────────────┘    └──────────────┘    │
│                                              │                   │
│                                              ▼                   │
│                                     ┌──────────────┐             │
│                                     │ Event Emit   │             │
│                                     └──────────────┘             │
└─────────────────────────────────────────────────────────────────┘
```

### 2.2 Turn life cycle

A Turn consists of the following stages:

```
Turn Input
    │
    ▼
┌─────────────────────────────────────────────────────────────┐
│ Phase 1: Input Processing                                    │
│ - Parse user input │
│ - Apply permission mode │
│ - Inject context (memory, system prompt) │
└─────────────────────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────────────────────┐
│ Phase 2: Model Request                                       │
│ - Build prompt (system + context + history + input) │
│ - Call ProviderAdapter │
│ - Handling streaming events │
│ - Log model_request event │
└─────────────────────────────────────────────────────────────┘
    │
    ├──▶ If there are Tool Calls
    │       │
    │       ▼
    │   ┌─────────────────────────────────────────────────────┐│
    │   │ Phase 3a: Tool Scheduling                           ││
    │ │ - Sort by dependency (read-only parallel, write serial) ││
    │ │ - Permission pre-check ││
    │ │ - Register pending permission ││
    │   └─────────────────────────────────────────────────────┘│
    │       │
    │       ▼
    │   ┌─────────────────────────────────────────────────────┐│
    │   │ Phase 3b: Tool Execution                            ││
    │ │ - Execution Tool ││
    │ │ - Capture results or errors ││
    │ │ - emit tool_result event ││
    │   └─────────────────────────────────────────────────────┘│
    │       │
    │       ▼
    │   ┌─────────────────────────────────────────────────────┐│
    │   │ Phase 3c: Result Aggregation                        ││
    │ │ - Summarize all tool results ││
    │ │ - Prepare for the next round of model request ││
    │   └─────────────────────────────────────────────────────┘│
    │       │
    │ └──▶ Return to Phase 2 (continue to call the model)
    │
    └──▶ If it is the final response
            │
            ▼
        ┌─────────────────────────────────────────────────────┐
        │ Phase 4: Turn Completion                             │
        │ - emit turn_complete event │
        │ - update projection │
        │ - Check if compact is required │
        └─────────────────────────────────────────────────────┘
```

### 2.3 State model

#### 2.3.1 SessionState

```typescript
interface SessionState {
  id: SessionId;
  createdAt: Date;
  updatedAt: Date;
  mode: CollaborationMode;
  status: SessionStatus;

  // event related
  eventLog: SessionEvent[];
  turnCount: number;
  totalTokenCount: number;

  //Context management
  contextWindow: number;
  contextUsed: number;
  compactBoundaries: CompactBoundary[];

  // concurrent
  pendingPermissions: PendingPermission[];
  activeToolCalls: ToolCall[];
}
```

#### 2.3.2 TurnState

```typescript
interface TurnState {
  id: TurnId;
  sessionId: SessionId;
  turnNumber: number;

  // Phase
  phase: TurnPhase;

  // Model related
  modelRequest?: ModelRequest;
  modelResponse?: ModelResponse;
  streamingParts: StreamingPart[];

  // Tool related
  toolCalls: ToolCall[];
  toolResults: ToolResult[];
  toolSchedule: ToolSchedule;

  // Permission related
  pendingPermissions: PermissionRequest[];
  resolvedPermissions: PermissionResult[];

  // result
  finalResponse?: string;
  error?: TurnError;
  resultType: TurnResultType;
}
```

#### 2.3.3 TurnPhase enumeration

```typescript
enum TurnPhase {
  Idle = 'idle', //waiting for input
  ProcessingInput = 'processing_input',
  AwaitingModelResponse = 'awaiting_model_response',
  Streaming = 'streaming',
  SchedulingTools = 'scheduling_tools',
  ExecutingTools = 'executing_tools',
  AggregatingResults = 'aggregating_results',
  AwaitingPermission = 'awaiting_permission',
  Completing = 'completing',
  Error = 'error',
}
```

---

## 3. Event design

### 3.1 Event classification

| Category | Event | Description |
|------|-------|------|
| **Session** | `session_created`, `session_resumed`, `session_forked`, `session_compacted` | Session life cycle |
| **Turn** | `turn_started`, `turn_input_received`, `turn_complete`, `turn_error` | Turn life cycle |
| **Message** | `user_message`, `assistant_message`, `system_message` | Message |
| **Model** | `model_request`, `model_streaming`, `model_complete`, `model_error` | Model call |
| **Tool** | `tool_call_scheduled`, `tool_call_started`, `tool_call_result`, `tool_call_error`, `tool_batch_complete` | Tool execution |
| **Permission** | `permission_requested`, `permission_resolved`, `permission_denied` | Permissions |
| **State** | `compact_boundary`, `rewind_triggered`, `checkpoint_created` | State Management |
| **Subagent** | `subagent_spawned`, `subagent_message`, `subagent_stopped` | Sub-Agent |
| **System** | `interrupt`, `cancel`, `resume`, `error` | System events |

### 3.2 Event structure

```typescript
//Basic Event
interface SessionEvent {
  id: EventId;
  sessionId: SessionId;
  turnId?: TurnId;
  type: SessionEventType;
  timestamp: Date;
  traceId: TraceId;
  sequenceNumber: number;
  payload: EventPayload;
  metadata?: EventMetadata;
}

// Tool Call Event example
interface ToolCallScheduledEvent extends SessionEvent {
  type: 'tool_call_scheduled';
  payload: {
    toolCallId: ToolCallId;
    toolName: string;
    input: unknown;
    dependencies: ToolCallId[];
    parallelGroupIndex: number;
    canRunParallel: boolean;
    schedule: {
      parallelGroups: ToolCallId[][];
      executionOrder: ToolCallId[];
    };
  };
}

interface ToolCallResultEvent extends SessionEvent {
  type: 'tool_call_result';
  payload: {
    toolCallId: ToolCallId;
    result: ToolResult;
    duration: number;
    outputSize: number;
  };
}
```

### 3.3 Event constraints

1. **Immutability**: Once created, an Event cannot be modified.
2. **Replayable**: Event store supports replay from any point
3. **Ordering**: sequenceNumber guarantees the order
4. **Propagable**: Contains traceId to support distributed tracing
5. **Versioning**: Event schema supports evolution

---

## 4. Projection design

### 4.1 Projection type

| Projection | Purpose | Update Timing |
|------------|------|----------|
| `SessionProjection` | The overall status of the Session | Any session events |
| `ConversationView` | Conversation history (used in prompt construction) | message event |
| `ToolCallView` | Tool call status | tool event |
| `PendingPermissionView` | Pending permission | permission event |
| `ContextBudgetView` | Token budget | model event |

### 4.2 Projection Update

```typescript
// EventReducer
function reduce(state: SessionProjection, event: SessionEvent): SessionProjection {
  switch (event.type) {
    case 'turn_started':
      return { ...state, currentTurn: createTurnProjection(event.payload) };

    case 'tool_call_result':
      return updateToolCallView(state, event.payload);

    case 'permission_resolved':
      return updatePendingPermissionView(state, event.payload);

    case 'compact_boundary':
      return applyCompactBoundary(state, event.payload);

    default:
      return state;
  }
}
```

### 4.3 Prompt build

```typescript
// ConversationView is used to build model prompt
interface ConversationView {
  messages: Message[];
  systemPrompt: string;
  compactBoundaries: CompactBoundary[];
  contextBudget: ContextBudget;

  //Build method
  toModelMessages(): ModelMessage[];
  estimateTokenCount(): number;
  shouldCompact(): boolean;
}
```

---

## 5. Tool Scheduling

### 5.1 Scheduling strategy

```typescript
interface ToolSchedule {
  items: ToolScheduleItem[];
  parallelGroups: ToolCallId[][]; // Groups that can be parallelized
  executionOrder: ToolCallId[]; // Final execution order
}

interface ToolScheduleItem {
  toolCallId: ToolCallId;
  toolName: string;
  dependencies: ToolCallId[];
  canRunParallel: boolean;
  readOnly?: boolean;
  destructive?: boolean;
  sideEffectScope?: ToolSideEffectScope;
  estimatedDuration?: number;
}
```

### 5.2 Scheduling rules

1. **Read-only / concurrentSafe tools can be parallel**: `Read`, `Glob`, `Grep`, `WebSearch`, and tools whose metadata explicitly declares `concurrentSafe: true`; only the provider-native `web_search` side request inside the `WebSearch` handler does not enter the local tool scheduling
2. **Write / destructive / non-concurrentSafe tools must be serial**: such as `Write`, `Edit`, `Bash`
3. **Dependencies must be executed first**: If Tool B depends on the result of Tool A, B must come after A
4. **Pending Permission blocking**: If there is an unapproved permission request, block related tools
5. **Scheduling must be consumed**: runtime must call `executor.executeSchedule(toolCalls, schedule, { signal })`, and schedule cannot be ignored before using the full amount of `executeBatch`

### 5.3 Scheduling algorithm

```typescript
function scheduleTools(toolCalls: ToolCall[]): ToolSchedule {
  // 1. Topological sorting
  const sorted = topologicalSort(toolCalls, getDependencies);

  // 2. Grouping: only put read-only/concurrentSafe tools into parallel groups within the same dependency layer;
  // Tools that have side effects or do not declare concurrency safety are grouped independently.
  const groups = groupByParallelSafety(sorted);

  // 3. Verify that there are no circular dependencies
  validateNoCycles(groups);

  return {
    items: sorted,
    parallelGroups: groups,
    executionOrder: flatten(groups),
  };
}
```

---

## 6. Permission integration

### 6.1 Permission process

```
Tool Call Request
    │
    ▼
┌─────────────────────────────────────────────────────────────┐
│ PermissionService.check(toolCall)                           │
│                                                               │
│ 1. Check permission mode (plan/build/yolo/auto) │
│ 2. Check allowed_tools / disallowed_tools │
│ 3. Check risk level │
│ 4. If you need to ask, emit permission_requested event │
│ 5. Wait for user response or automatic decision-making │
└─────────────────────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────────────────────┐
│ Decision results │
│                                                               │
│ - allow: continue execution │
│ - deny: emit tool_call_error and return denial information │
│ - escalate: trigger higher level approval │
└─────────────────────────────────────────────────────────────┘
```

### 6.2 Permission Mode

```typescript
enum CollaborationMode {
  Plan = 'plan', // read-only, generate plan
  Build = 'build', // Normal execution
  Yolo = 'yolo', // skip permission prompt
  Auto = 'auto', // reserved, not implemented yet
}
```

### 6.3 Permission Event

```typescript
interface PermissionRequestedEvent extends SessionEvent {
  type: 'permission_requested';
  payload: {
    toolCallId: ToolCallId;
    toolName: string;
    riskLevel: RiskLevel;
    reason: string;
    input: unknown;
  };
}

interface PermissionResolvedEvent extends SessionEvent {
  type: 'permission_resolved';
  payload: {
    toolCallId: ToolCallId;
    decision: PermissionDecision;
    reason?: string;
    userModifiedInput?: unknown;
  };
}
```

---

## 7. Context management

### 7.1 Context Budget

```typescript
interface ContextBudget {
  maxTokens: number;
  usedTokens: number;
  reservedTokens: number; // Fixed overhead such as system prompt, tool definitions, etc.

  //Budget for each part
  systemPromptBudget: number;
  conversationBudget: number;
  toolResultBudget: number;
  memoryBudget: number;
}
```

### 7.2 Compact trigger conditions

```typescript
interface CompactTrigger {
  condition: 'token_threshold' | 'turn_count' | 'manual';
  threshold: number; // such as 0.85 (85%)
  priority: CompactPriority;
}
```

### 7.3 Compact process

```
Trigger conditions are met
    │
    ▼
emit PreCompact Event
    │
    ▼
┌─────────────────────────────────────────────────────────────┐
│ Building Compact Boundary │
│                                                               │
│ - Identify messages that need to be retained │
│ - Generate summary │
│ - mark compact scope │
└─────────────────────────────────────────────────────────────┘
    │
    ▼
emit CompactBoundary Event (immutable)
    │
    ▼
Rebuild ConversationView
    │
    ▼
emit SessionCompacted Event
```

---

## 8. Error handling

### 8.1 Error type

```typescript
enum TurnErrorType {
  ModelError = 'model_error',
  ToolError = 'tool_error',
  PermissionDenied = 'permission_denied',
  ContextExceeded = 'context_exceeded',
  Timeout = 'timeout',
  Canceled = 'canceled',
  Unknown = 'unknown',
}

interface TurnError {
  type: TurnErrorType;
  message: string;
  cause?: Error;
  recoverable: boolean;
  retryable: boolean;
}
```

### 8.2 Error handling strategy

| Error Type | Strategy |
|------------|------|
| `ModelError` | Retry N times, exponential backoff |
| `ToolError` | Check if retryable, possibly skipping or downgrading |
| `PermissionDenied` | Returns denial information to the user |
| `ContextExceeded` | Trigger compact or end session |
| `Timeout` | Cancel the operation and try to restore |
| `Canceled` | Clean up the status and exit gracefully turn |

---

## 9. Candidate naming

| Concept | Candidate Name | Status |
|------|----------|------|
| Agent Runtime | `AgentRuntime`, `AgentEngine`, `TurnCoordinator` | L1 |
| Turn State | `TurnState`, `TurnContext`, `TurnRecord` | L1 |
| Event Reducer | `EventReducer`, `StateReducer`, `ProjectionUpdater` | L1 |
| Conversation View | `ConversationView`, `PromptBuilder`, `MessageHistory` | L1 |
| Tool Scheduler | `ToolScheduler`, `ToolCoordinator`, `ExecutionPlanner` | L1 |
| Permission Service | `PermissionService`, `ApprovalService`, `AccessController` | L1 |

---

## 10. Relationship with other modules

```
Agent Loop (this document)
    │
    ├──▶ ToolSystem
    │       ├── ToolRegistry
    │       ├── ToolRuntime
    │ └── ToolContract (see ToolContract RFC)
    │
    ├──▶ Provider
    │       ├── ProviderAdapter
    │ └── ProviderCapabilities (see ProviderCapability RFC)
    │
    ├──▶ PermissionService
    │       └── Permission/Mode/Risk Policy
    │
    ├──▶ Storage (EventStore)
    │       └── SessionEventStore, ProjectionStorage
    │
    ├──▶ MemoryPipeline
    │ └── Cross-session knowledge extraction
    │
    └──▶ SubagentRuntime
            └── Mailbox, InterAgentMessage
```

---

## 11. To be refined

- [ ] Specific algorithm implementation of Tool Scheduler
- [ ] Specific classification of Permission Risk Level
- [ ] Specific allocation strategy of Context Budget
- [ ] Compact Boundary specific schema
- [ ] Specific retry strategy for Error Recovery
- [ ] Integration point between Hook System and Loop

---

## 12. Reference sources

- [Model Context Protocol](https://modelcontextprotocol.io)
