# Tool Calling Loop implementation plan

> For details on model anomalies and tool call counting strategies, see [`model-anomaly-fallbacks.md`](./model-anomaly-fallbacks.md). PixCode is oriented to long-range tasks, and there is no hard stop condition for the number of tool calls; context/token limit triggers auto compact, and provider context overflow triggers reactive compact.

## Core loop

> For the steering semantics of continuing input while running, see [`turn-steering.md`](./turn-steering.md). Pending input can only be drained at the next model request boundary after tool results have been injected, and cannot be inserted between assistant tool calls and corresponding tool results.

```
┌─────────────────────────────────────────────────────────────────┐
│                        Tool Calling Loop                          │
│                                                                  │
│   ┌──────────────┐                                               │
│   │  User Input  │                                               │
│   └──────┬───────┘                                               │
│          │                                                        │
│          ▼                                                        │
│   ┌──────────────┐     ┌──────────────┐                          │
│   │  Call Model  │────▶│ Has Tool     │                          │
│   │  (messages)  │     │   Calls?     │                          │
│   └──────────────┘     └──────┬───────┘                          │
│          ▲                     │                                 │
│          │                     No                                  │
│          │                     │                                   │
│          │                     ▼                                   │
│          │              ┌──────────────┐                          │
│          │              │   Return     │                          │
│          │              │   Response   │                          │
│          │              └──────────────┘                          │
│          │                                                        │
│          │                     Yes                                │
│          │                     ▼                                  │
│          │            ┌──────────────┐                           │
│          │            │   Schedule   │                            │
│          │            └──────┬───────┘                            │
│          │                  │                                     │
│          │                  ▼                                     │
│          │          ┌──────────────┐                            │
│          │          │   Execute    │                             │
│          │          │   Tools      │                             │
│          │          └──────┬───────┘                             │
│          │                 │                                     │
│          │                 ▼                                     │
│          │          ┌──────────────┐                             │
│          │          │ Inject Tool  │                            │
│          │          │  Results     │                             │
│          │          │  (messages)  │                             │
│          │          └──────┬───────┘                             │
│          │                 │                                     │
│          │                 ▼                                     │
│          │          ┌──────────────┐     ┌──────────────┐        │
│          │          │ Call Model   │────▶│ Has Tool     │        │
│          │          │ (continue)   │     │   Calls?     │        │
│          │          └──────────────┘     └──────────────┘        │
└─────────────────────────────────────────────────────────────────┘
```

---

## 1. Responsibilities of key components

| Stages | Components | Responsibilities |
|------|------|------|
| Call Model | `AgentRuntime` | Maintain messages and call model adapter |
| ~~Permission Check~~ | ~~Skip for now, implement later~~ | |
| Schedule | `ToolScheduler` | Topological sorting, determining parallel groups |
| Execute | `ToolExecutor` | Execute the tool and return the result |
| Inject Results | `MessageHistory` | Append tool results to messages |
| Drain Pending Input | `AgentRuntime` | Append user input in the active turn queue as user messages |
| Continue | Loop | Exit if no tool calls are made |

The executor can stop subsequent batches due to permission denial, cancellation, or high-risk failure, but the provider-visible history must still inject a tool result for each tool call returned by the assistant this round. If subsequent batches are not actually executed, the executor returns a synthetic skipped/error result to avoid dangling tool calls for the next model request.

---

## 2. Implementation files

### 2.1 MessageHistory (new)

**File**: `packages/core/src/agent/message-history.ts`

```typescript
export interface MessageHistory {
  messages: ModelMessage[];

  //Initialization (optional: load historical messages)
  init(systemPrompt?: string): void;

  //Append user message
  addUser(content: string): void;

  // Append necessary runtime context; must not be used for tool call number hard stops
  addSystem(content: string): void;

  //Append helper messages (may contain tool_calls)
  addAssistant(content: string, toolCalls?: ToolCall[]): void;

  //Append tool results
  addToolResult(toolCallId: string, toolName: string, content: string, success: boolean): void;

  //Convert to model format
  toModelMessages(): ModelInputMessage[];

  // Get the current number of messages
  getMessageCount(): number;

  // Get cacheable messages (for cache optimization)
  getCacheableMessages(): ModelMessage[];
}

export class MessageHistoryImpl implements MessageHistory {
  private messages: ModelMessage[] = [];

  addAssistant(content: string, toolCalls?: ToolCall[]): void {
    this.messages.push({
      role: 'assistant',
      content,
      toolCalls: toolCalls?.map(tc => ({
        id: tc.id,
        name: tc.name,
        input: tc.input,
      })),
    });
  }

  addToolResult(toolCallId: string, toolName: string, content: string, success: boolean): void {
    this.messages.push({
      role: 'tool',
      content: success ? content : JSON.stringify({ error: content }),
      toolCallId,
      toolName,
    });
  }
}
```

### 2.2 Runtime.executeTurn (core loop)

**File**: `packages/core/src/runtime.ts`

```typescript
async executeTurn(input: string, attachments?: TurnAttachment[]): Promise<TurnResult> {
  const turnId = createTurnId();
  const traceId = createTraceId();
  const events: SessionEvent[] = [];
  let turnMachine = TurnMachineImpl.create(this.sessionId, this.turnNumber, input, traceId);
  turnMachine = new TurnMachineImpl(turnMachine.start());

  // Reuse session-level message history; multiple rounds of conversations within the same runtime will accumulate user/assistant/tool ​​messages
  const history = this.messageHistory;

  //Record turn_started
  const turnStartedEvent = this.createEvent('turn_started', { turnNumber: this.turnNumber, input }, { turnId, traceId });
  events.push(turnStartedEvent);
  await this.eventStore.append(turnStartedEvent);

  try {
    // Step 1: Add this round of user input to the session message history
    history.addUser(input);

    // Step 2: Tool Calling loop
    // toolCallCount is telemetry only. Long-running tasks are bounded by
    // cancellation, permissions, tool contracts, provider retry limits, and
    // context/token compaction rather than by a global tool-call count.
    let toolCallCount = 0;

    while (true) {
      // ===== Call model =====
      const tools = this.getTools(); // cached tool list

      let modelResponse: string;
      let toolCalls: ToolCall[] = [];

      turnMachine = new TurnMachineImpl(
        turnMachine.startModelRequest('claude', history.toModelMessages())
      );

      if (this.modelAdapter) {
        const result = await this.modelAdapter.generateText({
          model: this.defaultModelRef,
          messages: history.toModelMessages(),
          tools,
          abortSignal,
        });
        modelResponse = result.text;
        toolCalls = this.extractToolCalls(result);

        //Record usage (for cache analysis)
        this.recordUsage(result.usage);
      }

      // ===== Loop exit condition: None tool calls =====
      if (toolCalls.length === 0) {
        history.addAssistant(modelResponse);
        turnMachine = new TurnMachineImpl(turnMachine.complete(modelResponse));

        const completeEvent = this.createEvent('turn_complete', {
          response: modelResponse,
          tokenCount: 0,
          toolCallCount,
          duration: Date.now() - turnMachine.state.startedAt.getTime(),
          resultType: 'success',
        }, { turnId, traceId });

        events.push(completeEvent);
        await this.eventStore.append(completeEvent);

        this.turnNumber++;
        const projection = await this.rebuildProjection();

        return {
          response: modelResponse,
          turnId,
          events,
          projection,
        };
      }

      // ===== Record tool call count =====
      toolCallCount += toolCalls.length;
      await this.recordToolCallTelemetry({ toolCallCount });

      // ===== Record assistant messages (including tool_calls) =====
      history.addAssistant(modelResponse, toolCalls);

      // ===== ~~Permission check~~ Skip for now =====

      // ===== Scheduling tool =====
      const schedule = await this.scheduleTools(toolCalls);
      turnMachine = new TurnMachineImpl(
        turnMachine.scheduleTools(toolCalls, this.toScheduleState(schedule))
      );
      for (const item of schedule.items) {
        await this.emitToolCallScheduled(item, schedule);
      }

      // ===== Execute tools according to schedule =====
      turnMachine = new TurnMachineImpl(turnMachine.startToolExecution());
      const results = await this.executeTools(toolCalls, schedule, { abortSignal });
      for (const result of results) {
        turnMachine = new TurnMachineImpl(
          turnMachine.completeTool(result.toolCallId, {
            success: result.success,
            content: stringifyToolOutput(result),
          })
        );
      }
      turnMachine = new TurnMachineImpl(turnMachine.aggregateResults());

      // ===== Inject Tool Results into the message =====
      for (const result of results) {
        history.addToolResult(
          result.toolCallId,
          result.toolName,
          typeof result.output === 'string' ? result.output : JSON.stringify(result.output),
          result.success
        );
      }

      // ===== Continue the loop =====
    }
  } catch (error) {
    // Error handling...
    throw error;
  }
}
```

### 2.3 extractToolCalls adaptation

**File**: `packages/adapters/src/model/transform.ts`

```typescript
import type { ToolCall } from '@pixcode/core';

export function extractToolCalls(result: GenerateTextResult): ToolCall[] {
  const calls: ToolCall[] = [];

  for (const response of result.responses ?? []) {
    if (response.role === 'assistant' && response.toolCalls) {
      for (const tc of response.toolCalls) {
        calls.push({
          id: tc.id,
          name: tc.name,
          input: tc.input,
        });
      }
    }
  }

  return calls;
}
```

### 2.4 Tool cache

**File**: `packages/core/src/runtime.ts`

```typescript
export class AgentRuntime {
  private cachedTools: ModelToolContract[] | null = null;

  private getTools(): ModelToolContract[] {
    if (this.cachedTools === null) {
      this.cachedTools = this.registry.toContracts();
    }
    return this.cachedTools;
  }

  getToolRegistry(): ToolRegistry {
    return this.registry;
  }

  // invalidate when tool registration changes
  registerTool(entry: ToolEntry): void {
    this.registry.register(entry);
    this.cachedTools = null;
  }
}
```

---

## 3. Permission check integration

```typescript
private async checkPermissions(toolCalls: ToolCall[]): Promise<Map<ToolCallId, PermissionDecisionResult>> {
  const results = new Map<ToolCallId, PermissionDecisionResult>();

  for (const tc of toolCalls) {
    const entry = this.registry.get(tc.name);
    if (!entry) {
      results.set(tc.id, { allowed: false, reason: 'Tool not found' });
      continue;
    }

    const context: PermissionContext = {
      toolName: tc.name,
      input: tc.input,
      riskLevel: entry.metadata.riskLevel,
      mode: this.config.mode ?? 'auto',
    };

    const decision = this.permissionService.checkPermission(context, {
      riskLevel: entry.metadata.riskLevel,
    });

    if (decision.allowed) {
      results.set(tc.id, decision);
    } else {
      // Record permission request event
      await this.emitPermissionRequest(tc.id, tc.name, entry.metadata.riskLevel);
      results.set(tc.id, decision);
    }
  }

  return results;
}
```

---

## 4. Scheduling and Execution

The scheduling result is the execution contract of the runtime, not the log or prompt information. runtime must put `ToolSchedule.parallelGroups`
Give it to the executor's `executeSchedule()` for consumption; you must not return to `executeBatch()` after getting the schedule to call all tools
One-time parallel execution. This ensures that read-only tool parallelism, side-effect tool serialization, dependency order, permission blocking and failure short-circuit are observed in the same state machine path.

```typescript
private async scheduleTools(toolCalls: ToolCall[]): Promise<ToolSchedule> {
  const dependencies: ToolDependency[] = toolCalls.map((tc) => ({
    toolCallId: tc.id,
    toolName: tc.name,
    dependsOn: [],
    ...this.registry.getMetadata(tc.name),
  }));

  return this.toolScheduler.schedule(dependencies, READ_ONLY_TOOLS);
}

private toScheduleState(schedule: ToolSchedule): ToolScheduleState {
  return {
    items: schedule.items.map(item => ({
      toolCallId: item.toolCallId,
      dependencies: item.dependencies,
      canRunParallel: item.canRunParallel,
    })),
    parallelGroups: schedule.parallelGroups,
    executionOrder: schedule.executionOrder,
  };
}
```

The execution phase must satisfy the following events and cancellation contracts:

1. Each scheduled tool call is written to `tool_call_scheduled` before execution, and the payload contains at least `toolCallId`, `toolName`, `input`, `dependencies`, `parallelGroupIndex`, `canRunParallel` and the complete schedule summary.
2. At the beginning of each parallel group, only the persistent tool part corresponding to the group is marked as running; after the group is completed, `tool_batch_complete` is written.
3. `TurnMachine` phase real driver loop: `ProcessingInput -> AwaitingModelResponse -> Streaming -> SchedulingTools -> ExecutingTools -> AggregatingResults -> AwaitingModelResponse/Completing`.
4. `executeTurn(..., { abortSignal })` must pass the same signal to the model adapter, tool executor and each `ToolExecutionContext`; any level of cancellation should belong upward to the same `traceId`.
5. Interruption mark: After the round is stopped (`TurnCancelled`), or terminated by an external host failure (for example, projection exceeds limit, this round is recorded as TurnError), a normal user text is appended after the submitted assistant / tool result, and the model requested next time can be seen.
   - The tool batch has stopped during settlement (including the checkpoint being canceled during settlement): `[Request interrupted by user for tool use]`; other times (model request, waiting for the first token, streaming output): `[Request interrupted by user]`.
   - send-now preemption (`preserveQueueAutoDrainOnCancel`) is to deliver the next input without marking; cancellation before the start of the round loop (for example, the prompt in the queue is cancelled) is also not marked.
   - The mark is a message entry of the runtime source `interrupt_marker`: no bubbling, no transfer to the system under MCS; attachments bubble past it; participate in the line wrapping rules of adjacent users according to user input (only on the Anthropic protocol: the previous user text is supplemented with `\n`, and the mark itself is supplemented with `\n` when it is followed by user input).
   - Like other dynamic announcements, press the hidden reminder to persist: model-only synthetic user message, do not write the top-level `source` (App verifies this field according to the closed list, the new value will cause the old version to reject the entire session), the type is recorded in `runtimeMessage.source = "interrupt_marker"`; cold recovery restores the same entry, and the old version does not report an error if it does not recognize this type. If writing fails, only warn will be recorded, and the cancellation result will not be replaced.
   - The cold recovery round result is based on the mark: press canceled to close when there is a mark in this round (this error will still be displayed if there is a persistence error). Scenario: Stop after the final text has been completely output. The assistant record is `finish=stop` and there is no error; live displays canceled, and cold recovery must also be canceled.
   - Text of the tool cancellation result: In the batch that was stopped or aborted by host failure, the tool_result of the canceled tool (`ToolCancelled`: not started, executing, waiting for permission) to the model is unified as `The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.`, `is_error: true`. Only `modelContent` is changed (cold recovery replays from part metadata); `error.message` remains unchanged, and the tool card still displays the cancellation reason of each tool. Completed results before stopping, timeouts and other errors remain unchanged. The cancellation result of send-now preemption is not changed.
   - During send-now preemption, the foreground Agent that is waiting in the foreground (child is running) is transferred to the background, and the result is `async_launched`. After the child is completed, it is sent back via task-notification; the startup phase, the ending phase (the child has completed, failed, or idle timeout), the background execution is prohibited, and the completed tasks are still canceled. Other tools are canceled as usual. For the rules, see [turn-steering front-end sub-agent to back-end] (turn-steering.md# front-end sub-agent to back-end 2026-10-29).

---

## 5. Cache awareness

### 5.1 Message history and cache

```typescript
export interface MessageHistory {
  // Get the current cache prefix size (used to determine cache hit)
  getCachedMessageCount(): number;

  // Mark the number of cached messages
  setCachedMessageCount(count: number): void;
}

export class MessageHistoryImpl implements MessageHistory {
  private cachedMessageCount = 0;

  setCachedMessageCount(count: number): void {
    this.cachedMessageCount = count;
  }
}
```

### 5.2 Cache hit detection

```typescript
private recordUsage(usage: ModelUsage): void {
  if (usage.cacheReadTokens && usage.cacheReadTokens > 0) {
    // Provider reported cache hit
    //Can update cache statistics
    this.lastCacheHit = true;
    this.lastCacheTokens = usage.cacheReadTokens;
  }
}
```

---

## 6. Complete cycle timing

```
Turn Start
    │
    ▼
┌────────────────────────────────────────┐
│ Add User Message to History           │
└────────────────────────────────────────┘
    │
    ▼
┌────────────────────────────────────────┐
│ LOOP: Call Model                       │
│   - messages = history.toModelMessages│
│   - tools = registry.toContracts()     │
│   - result = model.generate()         │
└────────────────────────────────────────┘
    │
    ▼
┌────────────────────────────────────────┐
│ Check Tool Calls                       │
│   - If empty: BREAK, return response  │
│   - If has calls: CONTINUE            │
└────────────────────────────────────────┘
    │
    ▼
┌────────────────────────────────────────┐
│ Add Assistant Message (with calls)     │
│   history.addAssistant(text, calls)    │
└────────────────────────────────────────┘
    │
    ▼
┌────────────────────────────────────────┐
│ Permission Check                       │
│   - permissionService.check()         │
│   - emit permission_requested event  │
│   - filter denied tool calls          │
└────────────────────────────────────────┘
    │
    ▼
┌────────────────────────────────────────┐
│ Schedule Tools                         │
│   - scheduler.schedule()              │
│   - emit tool_call_scheduled event    │
└────────────────────────────────────────┘
    │
    ▼
┌────────────────────────────────────────┐
│ Execute Tools (sequential)             │
│   - executor.executeSchedule()        │
│   - emit tool_call_started/complete    │
└────────────────────────────────────────┘
    │
    ▼
┌────────────────────────────────────────┐
│ Inject Tool Results                    │
│   - history.addToolResult()           │
│   - one message per tool result       │
└────────────────────────────────────────┘
    │
    ▼
         LOOP BACK TO Call Model
```

---

## 7. Task list

| # | Task | File | Dependencies |
|---|------|------|------|
| 1 | MessageHistory class | `agent/message-history.ts` | None |
| 2 | extractToolCalls | `adapters/model/transform.ts` | None |
| 3 | Runtime Tool Loop | `runtime.ts` | 1, 2 |
| 4 | Tool cache | `runtime.ts` | 3 |
| 5 | Permission check integration | `runtime.ts` | 3 |
| 6 | Cache awareness statistics | `agent/cache-aware.ts` | 1 |
| 7 | Unit testing | `runtime.test.ts` | 1-5 |

---

## 8. Verification use cases

```
Case 1: No Tool Call
  Input: "Hello"
  Model: "Hi!"
  Output: "Hi!"

Case 2: Single Tool Call
  Input: "Read package.json"
  Model: (calls Read tool)
  Execute: Read package.json
  Result: "{ name: "test" }"
  Model: "The package.json contains..."
  Output: "The package.json contains..."

Case 3: Multiple Tool Calls
  Input: "Read all config files"
  Model: (calls Read x3)
  Execute: Read file1, file2, file3
  Result: content1, content2, content3
  Model: "Here are the configs..."
  Output: "Here are the configs..."

Case 4: Long-range Tool Calls
  Input: (triggers many tool calls)
  Count > 100
  Event: telemetry/log records toolCallCount
  No hard stop; tools remain available
  Context/token limit may compact before the next model request

Case 5: Tool execution failed
  Input: "Do something"
  Model: (calls Tool X)
  Execute: FAIL
  Result: { error: "..." }
  Model: "The operation failed because..."
  Output: "The operation failed..."
```
