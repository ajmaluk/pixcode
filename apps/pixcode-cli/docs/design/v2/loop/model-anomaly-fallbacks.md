# Model abnormality cover design record

## Document positioning

This article records the agent loop’s cover-up strategy for abnormal model behavior as a basis for subsequent implementation. Focus on covering scenarios such as too many tool calls, repeated tool calls, provider abnormal termination, streaming request failure, context overflow and malformed tool calls.

Core principles: **PixCode is oriented towards long-term tasks, and there is no hard stop condition for the number of tool calls, nor is there a global upper limit such as 100 by default**. Hard stops are only used for explicit resource or security boundaries, such as user cancellation, permission denial, tool timeout, output truncation, process termination, provider retry cap, context unrecoverable overflow, etc.

---

## 1. Common evasive tactics

- There is no global hard `max tool calls` limit; the `tool_calls` count is mainly used for metrics. Even if the `maxSteps` type of configuration exists, tools will still be passed to the model at runtime, which is essentially a prompt soft limit.
- The turn loop is driven by `needs_follow_up`: the model will be executed if a tool is needed and the results will be fed back, and it will end if there is no tool follow-up.
- The same tool and the same JSON input multiple times in a row can be used as doom loop signals and handed over to permission confirmation or model visibility prompts for processing.
- When the provider returns `stop` but also contains tool calls, continue processing the tool calls to avoid premature termination.
- malformed/unsupported tool call tries repair first; after failure, it switches to model-visible error output, and the turn is terminated only when fatal error occurs.
- Stream retry and request retry each have upper limits; context limit can trigger auto compact.
- API/stream errors, context overflow, excessive tool output, and bash/webfetch timeouts are all covered separately.

---

## 2. PixCode design principles

1. **Long-distance tasks are given priority**: tool call count is only used as telemetry/diagnostic input, not as a runtime gate; the number of calls is not limited by default.
2. **Exception observable**: All retries, compacts, and fallbacks must send events and carry `traceId`, `turnId`, `spanId` or an associated parent-child relationship.
3. **Model self-corrects first**: If an exception warning is introduced in the future, it can only be used as a visible prompt for the model. The tool will not be disabled, `ToolMaxCalls` will not be thrown, and the turn will not end directly.
4. **Resource boundaries can still be hard protected**: Tool timeouts, output sizes, process cancellations, permission denials, user interruptions, unrecoverable provider errors can be hard failed or interrupted. The resource budget of a single tool also falls into this category, such as the number of WebSearch requests for each ask of the dynamic workflow subagent (`tool/13-websearch.md`): exceeding the budget only causes the tool to return to model visibility errors, does not change the tools list, does not end the turn, and does not count the number of calls to other tools, so it is not the upper limit on the number of tool calls.
5. **Don’t swallow errors**: Low-level errors retain their original causes; only the loop boundary is responsible for deciding whether to turn into a model-visible warning, user prompt, or turn error.

Model network retry is performed by the PixCode adapter itself and does not use the AI ​​SDK internal retry. The default number of retries is 10, corresponding to `maxAttempts = 11` in the event; the log needs to record both `maxAttempts` and the derived `maxRetries`. The backoff strategy should support exponential backoff, jitter, `retry-after-ms` and `retry-after`, where the provider header only overrides the local backoff if the wait time is reasonable.

---

## 3. Tool call counting strategy

### 3.1 Configuration Contract

`maxToolCalls` is no longer a runtime configuration. Tool call counting is only used in log, trace, metrics, and diagnostic views. The global tool call warning threshold is not provided by default; if exception reminders are needed later, an independent guard configuration should be placed and non-blocking semantics should be maintained.

```typescript
interface ModelAnomalyGuardConfig {
  /**
   * Optional: When the cumulative tool calls in a single turn exceed this value, inject a warning into the model.
   * No reminder if not configured. Not a hard stopping condition.
   */
  toolCallWarningThreshold?: number;

  /**
   * How many times does the same tool name + stable JSON input appear in succession to trigger a repeated call warning.
   * Default 3.
   */
  repeatedToolCallWarningThreshold?: number;

  /**
   * A single turn can inject budget warnings at most several times to avoid contextual noise caused by the warning itself.
   * Default 3.
   */
  maxBudgetWarningsPerTurn?: number;
}
```

The historical `maxToolCalls` configuration should no longer affect runtime behavior. It can be ignored or deprecated at the configuration parsing layer during migration, but the core runtime should not read it, nor should it throw `ToolMaxCalls`.

### 3.2 Runtime behavior

The runtime evaluates context/token compact decisions before each model request. As long as the model still requires tool follow-up, it continues executing tools and feeding back results; if the active context reaches the compact threshold, it executes mid-turn compact before the next model request, resuming the current task upon successful compaction. When a provider explicitly returns context overflow, each model-step retry chain executes reactive compact at most once; in-place retries do not re-open compaction, and the guard resets only after a full tool result batch advances to the next model step. Auto and reactive compact also share a rapid-refill breaker of `<3 tool turns / 3 consecutive refills`, namely the `next_turn` guard reset and rapid-refill breaker.

When the total number of tool calls exceeds a certain number, the tools list will not be changed, a tool disabling message will not be injected, and the turn will not end.

### 3.3 Event Contract

```typescript
interface ModelAnomalyWarningPayload {
  category: 'tool_call_budget' | 'repeated_tool_call' | 'provider_finish_mismatch' | 'malformed_tool_call';
  severity: 'info' | 'warning';
  observedCount?: number;
  threshold?: number;
  toolName?: string;
  toolCallId?: ToolCallId;
  warningInjected: boolean;
  modelVisibleMessageId?: string;
}
```

Event requirements:

- `traceId` is required and will be used from the current turn.
- `turnId` is required.
- The event itself does not mean that the turn failed.
- If the warning copy contains a model input summary, it must be desensitized and truncated.

---

## 4. Repeated tool call warning

Repeated tool calls are a stronger loop signal than the total number. It is recommended to identify consecutive repetitions by `toolName + stableJson(input)`:

- By default, the warning is triggered three times in a row.
- Only give the model a warning, no hard stop due to repetition itself.
- For tools with side effects, it is still left to the permission system and tool contract to determine whether approval or rejection is required.
- `stableJson` must use structured serialization and does not rely on ordinary string concatenation.

The warning content should include the specific tool name and the number of repetitions, but should not directly expose the complete sensitive input.

### 4.1 Precise definition of continuous

The runtime maintains a repeated-tool-call streak that exists according to the life cycle of a single turn:

- The comparison key is `toolName + stableJson(input)`.
- Tool calls are entered into streak judgment one by one in the order in which the model is generated; when the assistant returns multiple tool calls in the same round at one time, they are also processed one by one in the order of return.
- Streak is incremented by one only if the comparison key of the current tool call is exactly the same as the previous tool call; otherwise it is reset to 1 and switches to the new comparison key.
- Runtime injection events such as `tool` result, permission event, scheduler event, compact event, etc. do not participate in streak comparison, nor will they interrupt the streak alone.
- After any new user input enters the current turn, the stream must be reset to avoid mistaking the user's continued attempt after explicit correction as a doom loop.
- The streak must be reset when a new turn starts.

### 4.2 warning trigger semantics

- A warning is only triggered when the streak crosses the threshold for the first time; for example, when the default threshold is 3, a warning is triggered for the third identical call, and the same warning is not injected repeatedly for the fourth and fifth times until the streak is interrupted and accumulated again.
- warning not only sends a session event, but also injects a visible prompt in the form of `<system-reminder>` into the model before the next model request.
- reminder only exposes `toolName` and the number of repetitions, and does not directly echo the complete input; if necessary, a desensitized summary can be retained in the runtime log.
- If the number of warning injections for a single turn has reached `maxBudgetWarningsPerTurn`, the event should still be generated, but `warningInjected=false` is used to prevent the reminder itself from becoming contextual noise.

---

## 5. List of abnormalities in other models

| Scenario | Cover-up strategy | Hard stop or not |
|------|----------|------------|
| tool calls many | log telemetry/trace only; optional non-blocking warning | no |
| Continuously repeat the same tool call | Inject model warning and event; use permission policy when there are side effects | No |
| provider `stop` with tool calls | Prioritize tool calls and log provider mismatch | No |
| malformed tool arguments | Convert the tool/function error into a visible tool/function error in the model and let the model correct it | No, unless the schema/adapter cannot construct the reflow |
| empty non-stop model result | Convert to `model_error`, send `turn_error` and display the error in TUI transcript | Yes |
| unsupported tool name | Visible error in recirculation model, prompting available tool range | No |
| stream disconnect/idle timeout | retry according to provider retry policy, turn error after reaching the upper limit | turn error after reaching the upper limit |
| request 429/5xx/network | Retry according to retry policy, record attempt and backoff | After reaching the upper limit, |
| context overflow | Try auto compact; continue if compact succeeds | continue if compact fails |
| tool output too large | truncate and keep artifact/ref | no |
| tool timeout / user cancel | Generate aborted/timeout tool result or turn cancel | Depends on tool contract |

---

## 6. Follow-up implementation tasks

1. Update contracts: add `ModelAnomalyWarning` event and payload schema.
2. Update runtime config: Remove the `maxToolCalls` reading path of core runtime.
3. Update runtime: Remove the hard stop logic that throws `ToolMaxCalls` when exceeding `maxToolCalls`.
4. Keep the normal tool follow-up sequence of prompt/message history to ensure that more than 100 tool calls do not generate special provider-visible messages.
5. Added detection of repeated tool calls: Counting consecutive same `toolName + stableJson(input)`.
6. Add tests:
   - No error will be thrown if tool call exceeds 100 times in a single turn.
   - Tool result follow-up will still be executed after more than 100 tool calls.
   - The number of tool calls does not generate a provider-visible message prohibiting further tool calls.
   - Consecutive repeated tool calls trigger a repeated warning.
7. Reserve resource hard protection test: tool timeout, output truncation, and user cancellation are still handled according to the tool contract.

---

## 7. Current implementation differences

Current implementation goal: `packages/core/src/runtime.ts` no longer uses `maxToolCalls` as a hard limit, tool call counts are only used for logs and result statistics.

Currently `packages/contracts/src/errors/index.ts` still contains `ToolMaxCalls`. During migration, a period of time can be retained for compatibility with historical events or old tests, but the new runtime should not treat tool call budget exceedance as a turn error.
