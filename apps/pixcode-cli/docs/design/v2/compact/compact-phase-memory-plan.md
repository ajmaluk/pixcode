# Compact stage and Memory transformation plan

## Document positioning

This article is based on PixCode's current compact implementation and lists what should be changed next: compact stage semantics, history replacement, context baseline and memory read/write path. It is an incremental plan for `docs/design/v2/compact/README.md` and `plan.md` and does not replace the existing compact main route.

The current implementation already has:

- `/compact` Manually compress the entry.
- auto compact policy and failed circuit breaker.
- reactive compact retry after provider context overflow.
- compact summary prompt, tool calls in summary replies are not executed (see README "Selection of summary text"), prompt-too-long retry.
- compact timeline part, summary message, compact boundary events.
- When resume resumes provider-visible history from the latest compaction boundary.
- compact phase/compactReason metadata, covering manual, pre-request, mid-turn and reactive paths.
- memory read path: Load lightweight summary from project `memory_summary.md`, inject as dynamic system context, and log skipped/loaded/failed.

The main gap is not "no compact", but:

- After compacting, it only replaces provider messages in memory, and lacks a stronger history replacement abstraction.
- context prefix is ​​missing for each rebuild, reference context baseline/diff.
- The memory write path does not yet have a background extraction/consolidation pipeline.
- There is no clear boundary between compact and memory.

## Todo: three compact stages

The three stages here refer to the three core timings of compaction: manual independent compaction, compaction before a new turn request, and compaction before a follow-up request in an agent turn. PixCode's existing reactive compact retry is a complementary capability and is retained but marked separately as `reactive/provider_overflow`.

- [x] T1: Add `CompactPhase` and `CompactReason` to the contract, and make the boundary/timeline payload optional.
- [x] T2: `/compact` manual entry marked `standalone_turn/user_requested`.
- [x] T3: The auto compact after the user message and before the first round of provider request is marked as `pre_request/context_limit`.
- [x] T4: The auto compact before the next round of provider request caused by tool follow-up or pending input is marked as `mid_turn/context_limit`.
- [x] T5: The compact retry after provider context overflow is marked as `reactive/provider_overflow` and is not mixed into the above three-stage statistics.
- [x] T6: Add a test for `mid_turn` compact to prove that compact occurs after a model response is completed and before the next sampling, rather than in the middle of the streaming delta.
- [ ] T7: Convergence summary persistence, boundary event, timeline completed and in-memory replacement to `HistoryReplacement` installation process.
- [x] T8: Clarify the processing strategy for initial context after compaction: both `pre_request` and `mid_turn` retain the existing context prefix in the first stage; reference context baseline/diff will be introduced later.
- [x] T9: In the first stage, only memory read path is implemented to ensure that memory instructions can be retained or reconstructed by compact as context prefix.
- [ ] T10: memory write path does not directly consume synthetic compact summary as the source of truth, giving priority to original user messages, tool results and verification evidence.

## 1. Comparison of existing implementations

### 1.1 Runtime trigger point

Currently, PixCode first writes user messages in regular turn, and then enters the tool loop. `autoCompactIfNeeded` is called before every model request.

```text
user input persisted
-> messageHistory.addUser
-> while true:
     drain pending input if modelStepCount > 0
     autoCompactIfNeeded
     build model messages
     model request
     if tool calls:
       execute tools
       inject tool results
       continue
     else:
       complete turn
```

This means that currently auto compact can already occur at two occasions:

- Before the first round of model requests: after user messages and before provider requests.
- Before tool follow-up: After the tool results are written into history and before the next provider request.

Both retain `trigger = auto` and are divided into `pre_request` and `mid_turn` through `phase`. PixCode has written this semantics into boundary/timeline.

Related code:

- `executeTurn` of `packages/core/src/runtime.ts`
- `autoCompactIfNeeded` in `packages/core/src/runtime.ts`
- `reactiveCompactAfterContextExceeded` in `packages/core/src/runtime.ts`
- `compactActiveConversation` in `packages/core/src/runtime.ts`

### 1.2 Contract layer

The current contract already has:

- `CompactTrigger`
- `CompactPhase`
- `CompactReason`
- `CompactStatus`
- `CompactTimelineStatus`
- `CompactFailureReason`
- `CompactBoundaryPayload`
- `CompactTimelinePayload`
- `buildPostCompactItems`
- `getItemsAfterLastCompactBoundary`

Lack:

- `initialContextStrategy`
- Token estimation source after compacting
- follow-up metadata, such as `needsFollowUp`, `modelStepIndex`

### 1.3 Persistence and resume

The current summary message will be persisted as user message and written:

- synthetic text part
- compaction part with `compactBoundary`

When resume, the hydrator resumes history from the latest compaction boundary. This already satisfies the first version of active chain truncation.

Still need to strengthen:

- Atomic semantics for compact timeline started/completed and boundary.
- Auditable structure of replacement history.
- Actual recovery testing of preserved segments.
- Recalculate token usage after compact or clarify the source of "estimate".

### 1.4 Memory

Currently, the first stage read path has been implemented: bootstrap derives the project memory root from the CLI storage root and the current workspace. The runtime reads `memory_summary.md` in the context initialization phase and injects the dynamic system section through `ContextSource = "memory"`. Reading behavior is controlled by `features.memory`, `memory.use` and `memory.summaryMaxBytes`. Missing or empty summary only records skipped debug logs.

The write path is still not implemented. Memory continues to be modeled as an independent capability and is not stuffed inside `packages/core/src/compact`. Compact can later rely on memory as a summary source, but memory writing, indexing, citation and background consolidation still need to be designed independently.

## 2. Target design

### 2.1 Compact phase and compactReason

Add new contract:

```ts
export const CompactPhase = {
  StandaloneTurn: "standalone_turn",
  PreRequest: "pre_request",
  MidTurn: "mid_turn",
  Reactive: "reactive",
} as const;

export const CompactReason = {
  UserRequested: "user_requested",
  ContextLimit: "context_limit",
  ModelDownshift: "model_downshift",
  ProviderOverflow: "provider_overflow",
} as const;
```

Mapping:

| current path | trigger | phase | compactReason |
| --- | --- | --- | --- |
| `/compact` | `manual` | `standalone_turn` | `user_requested` |
| After user message, before first round of request auto compact | `auto` | `pre_request` | `context_limit` |
| tool follow-up before auto compact | `auto` | `mid_turn` | `context_limit` |
| provider overflow followed by compact retry | `reactive` | `reactive` | `provider_overflow` |
| Future model downgrade/switch small window model | `auto` | `pre_request` | `model_downshift` |

Both `CompactBoundaryPayload` and `CompactTimelinePayload` should contain `phase` and `compactReason`. The old field `trigger` is retained to avoid UI and reducer breakage. The existing `reason` field on the Timeline is reserved for failure/display reasons and is not reused as compact trigger reasons.

### 2.2 MidTurn compact

The current runtime already runs auto compact before the next request from the tool loop, but the phase needs to be explicitly identified.

It is recommended to add:

```ts
type CompactRequestContext = {
  trigger: CompactTrigger;
  phase: CompactPhase;
  compactReason: CompactReason;
  modelStepIndex: number;
  hasToolFollowUp: boolean;
  hasPendingInput: boolean;
};
```

In the while loop:

```text
if modelStepCount === 0:
  phase = pre_request
else:
  phase = mid_turn
```

If `modelStepCount > 0` and tools or drained pending input have just been executed, auto compact will continue to the next model request after completion. This is the `mid_turn` semantics.

acceptance:

- When a long task with tool call triggers auto compact before the second model request, `phase = mid_turn` in the event.
- No follow-up the final assistant Doesn't trigger after text mid-turn compact.
- compact is not triggered during streaming delta.

### 2.3 History replacement abstraction

Currently `messageHistory.replaceMessages(postCompactMessages)` is memory replacement, and persistence relies on summary message + compaction part. The next step should be to converge this into an explicit interface:

```ts
interface HistoryReplacement {
  boundary: CompactBoundaryPayload;
  replacementMessages: ModelInputMessage[];
  summaryMessageId: MessageId;
  preservedSegment?: CompactPreservedSegment;
  tokenUsageEstimate: {
    value: number;
    method: "estimated" | "provider_usage" | "provider_count";
  };
}
```

`compactActiveConversation` does not directly write summary, boundary, timeline, messageHistory, but generates replacement, which is then installed atomically by a session history service.

In the short term, the existing writing method can be retained, but spec and testing must be completed first to avoid subsequent complications in partial compact, memory compact, and resume relink.

### 2.4 Reference context baseline

The purpose of the reference context baseline is to avoid repeatedly injecting the complete initial context in each round: diff is only injected when the baseline changes. PixCode's current context builder builds the complete prefix each time it is initialized.

It is recommended to take two steps:

1. Don’t do diff first, just define `ContextBaseline` in spec:

```ts
interface ContextBaseline {
  baselineId: string;
  turnId?: TurnId;
  modelRef: string;
  cwd: string;
  permissionMode: string;
  userInstructionsHash?: string;
  projectContextHash?: string;
  skillsHash?: string;
  memorySummaryHash?: string;
}
```

2. After compact/memory is stable, split the context builder into:

```text
buildInitialContext
buildContextDiff
recordContextBaseline
clearContextBaselineAfterCompact
```

MidTurn compact If you want to continue the request immediately, you cannot rely on the "next round of initialization" to restore the context; you need to retain or reinsert the necessary context prefix in the replacement messages.

### 2.5 Memory read path

First do a lightweight read path without background writing.

Table of contents:

```text
<storage.dir>/memories/
  memory_summary.md
  MEMORY.md
  skills/
  rollout_summaries/
```

Configuration:

- `features.memory` controls the main switch.
- `memory.use` controls whether read instructions are injected.
- `memory.root` is derived from `storage.dir` by default and no new environment variables are added.
- `memory.summaryTokenLimit` Default 5000.

Added context section:

- source: `memory`
- injection target: `system` or `meta_user`, the first version recommends `system` as a developer-side command injection.
- The content only contains `memory_summary.md` and search rules, not all memory files.

The first version does not require the model to output XML citation, but an optional citation contract should be designed, and later the TUI or debug can track "which memory files are used in this round".

### 2.6 Memory write path

In the second stage, background generation is performed, which cannot be done at the same time as read path.

In two stages:

```text
Phase 1:
  completed sessions/transcripts
  -> raw memory JSON/markdown
  -> state DB

Phase 2:
  raw memories
  -> memory workspace
  -> restricted consolidation agent
  -> MEMORY.md, memory_summary.md, skills/*, rollout_summaries/*
```

limit:

- ephemeral session does not generate memory.
- subagent does not generate memory by default.
- consolidation agent disables memory to avoid recursion.
- The consolidation agent sandbox only allows writing to the memory root.
- memory update needs to be auditable, retryable, and pauseable.
- When the user explicitly requests memory update, write `extensions/ad_hoc/notes/` instead of directly changing `MEMORY.md`.

### 2.7 The relationship between Compact and Memory

compact and memory are separate modules, but they are related through the initial context and transcript evidence chains.

On the read path, memory instructions are part of the initial context. In other words, if the replacement history loses the context prefix after compacting, the next model request will lose the rules of "how to check memory and how to reference memory". The injection rules of initial context are distinguished by phase:

- Manual compact and `pre_request` compact: clear the reference baseline after compact, let the next regular turn completely rebuild the initial context, and do not inject it into the replacement history.
- `mid_turn` compact: The same turn will continue to request the model immediately, and the initial context must be inserted back into the replacement history immediately (before the last user message).

PixCode does not have reference baseline/diff in the first stage, and this constraint must still be maintained: after `mid_turn` compact is completed, the context prefix of the next provider request must still contain system, project instructions, skills and memory read instructions.

On the write path, memory should not treat the compact summary as the only source of truth. Memory extraction should trust the original user message, tool call/result and verification evidence in the transcript, and exclude synthetic content such as compaction products, developer message, and reasoning. PixCode should comply with the following when doing subsequent memory writes:

- Compact summary can be used as a navigation clue to help understand what happened in a long session.
- Fact storage in long-term memory must go back to the original transcript, tool results, test output, or explicit user preferences.
- The consolidation agent disables memory read/write by default to prevent the memory generation process from recursively polluting itself.
- Compact boundary and replacement history still need to be persisted, because resume and subsequent memory jobs may rely on it to reconstruct interpretable session traces.

## 3. Implementation sequence

### M1: Phase/Reason Contract

document:

- `packages/contracts/src/compact/index.ts`
- `packages/contracts/tests/compact.test.ts`
- `docs/design/v2/compact/README.md`

Work:

- Added `CompactPhase`, `CompactReason`.
- Add optional `phase` and `compactReason` to timeline/boundary schema.
- reducer remains compatible.
- Test schema for compatibility with old payloads.

### M2: Runtime annotation phase

document:

- `packages/core/src/runtime.ts`
- `packages/core/tests/runtime-compact.test.ts`

Work:

- Add `phase`/`compactReason` parameters to `autoCompactIfNeeded`.
- `modelStepCount === 0` is marked as `pre_request`.
- `modelStepCount > 0` is marked as `mid_turn`.
- reactive compact tagged `reactive/provider_overflow`.
- manual compact marked `standalone_turn/user_requested`.

acceptance:

- The auto compact event before the first round of requests is `pre_request`.
- The auto compact event before tool follow-up is `mid_turn`.
- provider overflow retry event is `reactive`.

### M3: MidTurn test completion

document:

- `packages/core/tests/runtime-compact.test.ts`
- `packages/core/tests/runtime-tool-loop.test.ts`

Work:

- Construct a model and return tool call.
- tool result exceeds the threshold after entering history.
- compact before next model request.
- Assert that the summary context contains the scene after the tool result and does not contain the old history.

This step mainly proves that the existing mechanism can already bear the `mid_turn` semantics.

### M4: Memory read path (completed)

document:

- `packages/contracts/src/config/index.ts`
- `packages/core/src/context/types.ts`
- `packages/core/src/context/builder.ts`
- `packages/core/src/context/sections/memory.ts`
- `packages/adapters/src/config/schema.ts`
- Added memory file reading adapter or injection port

Work:

- Define memory config.
- context builder supports memory section.
- Read summary from `storage.dir/memories/memory_summary.md`.
- Do not inject if digest does not exist or is empty.
- Skip completely when `features.memory = false`.

test:

- No memory files are not injected.
- Inject retrieval rules when there is a memory summary.
- The summary is truncated when it exceeds the token limit.
- Files are not read when memory is disabled.

Current implementation files:

- `packages/core/src/runtime/methods/context.ts`
- `packages/core/src/context/sections/memory.ts`
- `packages/core/tests/runtime-memory.test.ts`

### M5: History replacement service

document:

- `packages/core/src/compact/*`
- `packages/core/src/agent/message-history.ts`
- `packages/core/src/agent/session-history-hydrator.ts`
- `packages/core/tests/runtime-compact.test.ts`
- `packages/core/tests/session-history-hydrator.test.ts`

Work:

- Convergence summary persistence, boundary event, timeline completed, and in-memory replacement into one installation process.
- Define rollback behavior for installation failures.
- Reserve real implementation for preserved segment.

This step does not change user behavior, but paves the way for partial compact, session memory compact and replacement history installation.

### M6: Memory write pipeline spec

First, just write the spec and not implement it.

document:

- `docs/design/v2/memory/README.md`
- `docs/design/v2/memory/write-pipeline.md`

content:

- transcript/session selection strategy.
- raw memory schema.
- consolidation agent sandbox.
- state DB job claim/lease/retry.
- secret redaction.
-memory citation.
- ad-hoc user memory update.

## 4. Things not to be done currently

- Does not connect to the remote compact interface on the provider side.
- Not compact in the middle of streaming delta.
- Do not cram all memory files into each provider request.
- Don't let compact automatically write long-term memory.
- Do not add `PIXCODE_` environment variable.
- Do not merge the memory write path and read path online at once.

## 5. Risks

- MidTurn compact If the replacement context loses the tool call/result pairing, the next provider request will be illegal.
- memory summary If it is too wide, it will pollute all tasks; if it is too narrow, it will not be able to guide retrieval.
- phase/compactReason If you only write logs without entering the contract, TUI and debug app still cannot consume stably.
- Implementing context baseline/diff too early will amplify the complexity. It is recommended to wait until phase and memory read path are stable before doing it.
