# Model Request Output Cap Policy

Updated: 2026-11-17

This document explains how pixcode-cli converts model-level `maxOutputTokens` into per-request output budgets. Desktop local, remote workspaces, and mobile Web remote control reuse the same agent request chain with consistent policy.

## Model-Level Budgets

ModelFactory creates Active Models from Effective Model Config. Ordinary Turns select output budgets from `model.optionSpecs.maxOutputTokens.max`, then apply this round's preflight cap; Compact summaries use Auto Compact output reserves. Final budgets pass through request-level `options.maxOutputTokens` into Models, belonging to no long-lived ModelSelection and not re-inferred from old Settings structures, Catalogs, Provider IDs, or modelIds.

```ts
const effectiveMaxOutputTokens = model.optionSpecs.maxOutputTokens.max;
```

32K is not an independent global hard cap. Models declaring 64K have effective 64K; declaring 16K gives effective 16K; no second `min(modelMaxOutputTokens, 32K)` clipping applies.

Built-in generic Model Config Rules declare complete default Option Specs; concrete models and Personal Rules override only differing leaves. Active Models' `optionSpecs.maxOutputTokens` is therefore always complete; request-level budgets must still pass Model validation.

## Provider Request Fields

Core computes only this round's final `maxOutputTokens` without request categories or Provider field hints. Active Models' `optionSpecs.maxOutputTokens.map` maps that final value to target API Schemas' raw JSON fields:

- **Anthropic Messages**: usually maps to `max_tokens`;
- **OpenAI Chat Completions**: usually maps to `max_completion_tokens`; compatible protocols may declare `max_tokens`;
- **OpenAI Responses**: maps to `max_output_tokens`.

Adapters execute that Map after AI SDK base serialization and protocol compatibility, before request safety validation and network sending. They no longer pass generic `maxOutputTokens` to AI SDK simultaneously, nor retain 32K fallbacks, Provider ID branches, fixed-thinking adjustments, or raw-field cleaning. Concrete mappings belong only to Model Config Rules matching current `providerId/modelId/api.type/baseURL`; see [Model Option Map and Raw Request Bodies](./working-memory/provider-refactor/design/model/model-option-map.md) for complete contracts.

## Fixed Budget Strategy (3.12.2)

All new Runtimes (desktop local, remote workspaces, mobile shared-host, pure CLI, subagents) uniformly use `preflight-v1`. `client/configs.modelContextBudget.strategy` is no longer consumed; protocol fields compatible with old Hosts still accept `legacy`, but normalize at this version's Runtime boundaries to the shared constant `DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY`. Running old processes do not hot-switch; Runtimes created or cold-restored after upgrades adopt new rules.

`getModelContextBudgetStrategy()` retains service-compatibility interfaces but returns only shared constants without reading caches, issuing requests, or starting timers/background refreshes. Local Host and remote workspace preference bridges use shared constants directly; `runtime-materialization` and `user-execution` read only necessary local Settings while retaining scope isolation. Budget values write no Settings, databases, or provider configurations; existing client-config requests and other consumers are wholly unchanged.

```text
Necessary local Settings + fixed preflight-v1 -> runtime preferences -> Runtime -> subagents
client/configs -> plans/pages/actual idle-tool creation (no budget or chat-startup participation)
```

Rationale: old implementations waited up to 5 seconds for remotes at each Runtime creation for rollbackable algorithms, with repeated creation serially amplifying waits. After unifying algorithms, remote selection and legacy branches delete without extra caches, timeouts, or background-task compensation.

## Auto Compact Input Windows

Output reserves are at least 21K, large windows reserve 8% of windows capped at model output limits; legacy 95% thresholds no longer apply:

```ts
const outputReserve = Math.min(
  effectiveMaxOutputTokens,
  Math.max(21_000, Math.floor(contextWindow * 0.08)),
);
const inputWindow = Math.max(0, contextWindow - outputReserve);
const compactThreshold = Math.max(0, inputWindow - 13_000);
```

| context/effective output | reserve (= summary max_tokens) | compact threshold |
| ------------------------ | -----------------------------: | ----------------: |
| 128K / 64K               |                            21K |               94K |
| 200K / 128K              |                            21K |              166K |
| 500K / 128K              |                            40K |              447K |
| 1M / 128K                |                            80K |              907K |

For windows up to 262,500, 8% does not exceed 21K and thresholds match old algorithms. Output caps under 21K retain as-is. Input `legacy` or old percent overrides do not change this algorithm. Auto Compact token sources, 13K buffers, failure circuit-breaking, and timeline semantics are unchanged.

Rationale: reserves were fixed at 21K with summary outputs capped at 20K. 1M-window models triggered compression only near 960K input, with reasoning and `<analysis>` sharing that 20K, summaries often truncated by `length` and unclosed `<summary>` persisting as-is. Summary caps now equal reserves (see "Compact Request Boundaries"); proportionally enlarging reserves for large windows leaves summary space for large-window models while small-window trigger timing and summary caps stay basically unchanged. The cost is large-window models compressing earlier and more frequently.

## Main-Request Preflight Cap

Before each main-model step (including tool continuations) sends, reuse Auto Compact's existing usage estimation: search backward from current provider-visible message projection tails for the nearest committed real assistant with valid `tokens`. That assistant's provider usage serves as context baselines, with local incremental estimation only for messages after it; without valid assistants, continue full local estimation. Usage attribution comes directly from existing `AssistantMessageInfo.tokens` without new second `providerUsage` persistence fields or persisted absolute message indexes as anchors. Responses not yet committed to history do not join scans. After Compact replaces provider-visible old prefixes, preserved assistants' original usage no longer represents current contexts; runtime and cold-start projections zero usage only on preserved-message copies. Assistants added after Compact are outside that scope and retain their own tokens; persisted transcripts' original tokens are unmodified. Old Compact data without preserved segments keeps compatibility paths.

Local increments reuse Compact's shared estimator: each message estimates as `ceil(provider-visible character count / 3)`, with assistant tool-call names and serialized inputs counted. OTB09 locks boundaries with `inputTokens=1` and 255,984-character user messages; that provider usage anchor already covers the previous assistant, so suffixes estimate only new post-anchor user messages at 85,328 (token-budget reminders default off, with no reminder lines this round): `estimatedCurrentUsage = 1 + 85,328 = 85,329`. Thus at 128K context this round sends `max_tokens = 128,000 - 85,329 - 1,000 = 41,671`.

```ts
const estimatedAvailable = Math.floor(contextWindow - estimatedCurrentUsage - 1_000);
const finalMaxOutputTokens =
  Number.isFinite(estimatedAvailable) && estimatedAvailable > 0
    ? Math.min(effectiveMaxOutputTokens, estimatedAvailable)
    : effectiveMaxOutputTokens;
```

- No minimum sendable is set and no `<3000` branches are added; 2,999 or 1 send at computed values.
- Reasoning Maps and output-cap Maps each read their own final Option values; core does not infer Provider thinking budgets here.
- Caps belong only to current model steps without modifying requests, Settings, or model configurations; recompute after Compact.
- Compact summaries, titles, TCV, and workspace/internal requests do not use Preflight Cap.
- Still over-window after clipping triggers no provider-number parsing or reduction retries, continuing into existing error classification and reactive compact.

### Mixed-Length Smoke Contract

Use two fixed-seed groups to verify complete chains from baselines and consecutive caps to Auto Compact:

| Scenario                              | effective input window |                cap start | Auto Compact threshold |
| ------------------------------------- | ---------------------: | -----------------------: | ---------------------: |
| `64K context + 48K maxOutputTokens`   |      `64K - 21K = 43K` |   `64K - 48K - 1K = 15K` |      `43K - 13K = 30K` |
| `200K context + 128K maxOutputTokens` |    `200K - 21K = 179K` | `200K - 128K - 1K = 71K` |    `179K - 13K = 166K` |

```text
Empty Session
   |
   v
Fixed-seed real user messages of varying lengths
   |
   +-- estimated usage <= cap start --> max_tokens=baseline
   |
   +-- cap start < estimated usage < Auto Compact threshold
   |        `--> max_tokens=min(baseline, context - usage - 1K), monotonically shrinking for at least two consecutive rounds
   |
   `-- estimated usage >= Auto Compact threshold
            `--> Auto Compact summary(max_tokens=reserve)
                                      |
                                      v
                              Continue original pending user messages
                                      |
                                      v
                              Recompute caps by post-compression usage
```

200K/128K scenarios' tails use few fine-grained messages advancing actual `max_tokens` sequentially to about 34.3K and 33.1K; theoretical boundaries are `200K - 166K - 1K = 33K`. Next messages just crossing 166K thresholds must Compact first without sending main requests at or below 33K. This covers both boundary sides without many tiny rounds.

"Exhausting the window" here means reaching effective input thresholds jointly defined by 21K reserves and 13K buffers, not bypassing Auto Compact to forcibly fill raw context windows. Tests fix only two input-length sequences and synthetic provider usage without runtime random seeds, provider errors, tool calls, queues, or remote-control combinations.

## Compact Request Boundaries

Compact summaries no longer use independent 20K caps, directly using Auto Compact output reserves:

```ts
// Shares one policy configuration with Auto Compact and Microcompact (model windows, compact configuration, effective output caps).
const compactSummaryMaxOutputTokens = getAutoCompactOutputReserveTokens(autoCompactPolicyConfig);
```

Reserves are output space reserved for summaries: Auto Compact triggers at `context - reserve - 13K`; at trigger, summary-request inputs approximately equal that threshold plus compact prompts (about 2K), staying within windows after output reserves. 13K buffers are not for summaries.

- Summary caps depend only on models (windows, output caps) and compact configuration without reading provider usage or local estimation. Thus when retrying after truncating old rounds or stripping media, caps are unaffected by stale usage.
- Windows up to 262,500 use `min(effective, 21K)`, basically matching old 20K; large windows grow by 8% — see the reserve column above.
- In these cases `input + reserve` may exceed windows: single-step increments pushing inputs clearly past thresholds, Reactive Compact, manual `/compact`, or near-window compression with Auto Compact off. Strict providers reject into existing compact prompt-too-long recovery: Auto/Reactive moves more recent rounds into preserved segments and reselects; Manual/Partial/SessionMemory drops oldest rounds and retries; outputs do not shrink by remaining windows.

Compact decides only this round's `maxOutputTokens` values; they project with reasoning levels through the same Option Map chain onto final raw request bodies without Adapter fixed-thinking budget conversions. Reasoning and summary bodies share this budget; Compact does not disable reasoning, avoiding request-parameter changes that would break prefix caches shared with main requests.

When successful summary responses end at output caps (normalized `length`, or raw `max_tokens` etc., judged as Output-limit Continue), summaries may be incomplete: Runtime logs `compact.summary.output_limit` warns (including finish reasons, output and reasoning tokens, request caps, body lengths), with summaries still persisting under original logic. Empty-body normalized `length` first counts as over-window pressure without that warn; other empty-body output-cap endings log warns, then report summary-generation failures under existing logic.

## Output-limit Continue Recovery

Ordinary Main Agents, Subagents, and workflow children share one output-limit recovery logic. Successful model responses without complete tool calls enter recovery on any of these stop reasons:

- normalized `finishReason === "length"`;
- Raw reasons are `max_tokens`, `max_output_tokens`, or `model_context_window_exceeded`.

Successful responses' `model_context_window_exceeded` with valid partials still recovers via Continue above. The new exception covers only explicit over-window without bodies, valid reasoning (including opaque metadata), or complete tool calls: Adapters convert to existing `ModelContextExceeded` before successful finish/completed, with Core's original exception-recovery paths executing Reactive Compact and retrying current requests without appending Continue. Usage does not join empty-output judgment.

Empty content originally taking three Continues was intentional design; this change modifies only that empty over-window boundary. Valid partials keep bodies/thinking and continue under original rules; ordinary `length` and output-token caps are unchanged, and Core's original successful over-window compatibility branches and explanatory comments remain. Adapters do not judge Continue eligibility or change non-streaming metadata passthrough.

Protocol adapters' standard normalization boundaries follow; runtime consumes only normalized/raw facts without re-inferring from HTTP event names:

| Protocol             | provider raw terminal state                                           | adapter normalized finish reason |
| -------------------- | --------------------------------------------------------------------- | -------------------------------- |
| Anthropic Messages   | `stop_reason=max_tokens`                                              | `length`                         |
| Chat Completions     | `finish_reason=length`                                                | `length`                         |
| OpenAI Responses API | `response.incomplete` + `incomplete_details.reason=max_output_tokens` | `length`                         |

Some nonstandard OpenAI-compatible services return `finish_reason=max_tokens` in Chat Completions. AI SDK retains `rawFinishReason=max_tokens` for that unknown enum with normalized values possibly `other`; runtime raw-reason compatibility branches still recover. Adapter focused wire tests fix this `other + raw=max_tokens` example, while Desktop OTC11 verifies end-to-end normalization with both standard protocols' native terminal states. Once Runtime confirms steps are output-limit by combining normalized/raw reasons and complete tool-call facts, canonical `finishReason` unifies to `length` before generating `ModelComplete`, usage facts, and transcript finishes; adapter network/model-io, Runtime diagnostics, and `providerMetadata.rawFinishReason` retain provider original facts.

Context overflows thrown as real request errors are outside this section and keep existing Reactive Compact. Complete tool calls outrank output-limit; judgment uses all tool calls adapters finished assembling, not only locally executable ones. The exception is server built-in tool rounds (see `apps/pixcode-cli/docs/design/v2/model/anthropic-stream-compat.md` "Provider Built-In Tool Multi-Round Replay"): those calls already split in streams into prior rounds with results committed separately, are not this step's final calls, and do not join this judgment; truncated final rounds continue normally. Unsplit provider calls such as web_search still count as complete tool calls. Only on output-limit criteria above may responses with empty text, reasoning, and usage recover; other empty responses keep suspicious-empty errors.

Recovery appends at most 3 user-role Continues, so one recovery chain produces at most 4 ordinary model requests. Copy must stay exactly identical:

```text
Output token limit hit. Resume directly — no apology, no recap of what you were doing. Pick up mid-thought if that is where the cut happened. Break remaining work into smaller pieces.
```

Continue is ordinary user text, not wrapped as `<system-reminder>`, immediately following truncated assistants (or previous messages without real partials). It persists as hidden reminders under the same mechanism as interruption markers:

- Runtime entries are `{ role: "user", content: <the copy above> }` with `metadata.source = "output_token_continuation"` (CLI-internal sources; stored `semantics.source` is free strings without new enum values).
- Truncated assistants first commit through existing paths; then `persistRuntimeReminderMessage` writes synthetic user records (`semantics.kind = "system_reminder"`, `uiVisibility` / `transcriptVisibility` hidden, `providerVisibility` visible) with plaintext bodies; after successful writes they enter canonical `MessageHistory` and this round's requests. Write failures throw upward and fail rounds without falling back to memory-only Continue.
- On cold recovery, hydrators restore the same entries by `runtimeMessage.source`, making live and cold-recovery requests byte-identical.
- Subsequent requests (this round's remaining and later rounds') retain it as-is: this round's last request prefixes next rounds' first requests, and truncated assistant segments no longer merge into one. Exception: when rounds end with Continue (4th truncations without output, or continuation requests stopped mid-flight), next user texts append after it under newline rules below, with one extra newline at Continue ends and only the last block differing. Requests ending with user prompts stopped behave the same.
- It is not real user input: it shows as no user bubbles, produces no protocol events, and rewind anchors, fork / edit inputs, latest-real-user judgments, user-round counting, and Memory extraction all skip it.
- When adjacent users merge, user texts immediately before it end with newlines (judged by `metadata.source`).
- Forking at truncated assistants copies this Continue and same-round later assistants under existing extension rules.
- When users stop continuation requests mid-flight, history order is `[partial assistant, Continue, interruption marker]`, identical live and cold-recovered.
- Compatibility: pre-change sessions lack these records and replay unchanged. Old versions reading new records do not recognize this source and replay as ordinary synthetic user text without erroring.

Compact likewise treats Continue as ordinary history: Continues in to-be-summarized parts enter summary requests, and Continues in preserved segments stay with preserved segments (identical live and cold-recovered); `ModelRequest` events and actual requests are the same messages. Anthropic wire acceptance covers one and three Continues: after adjacent-user merging, exact copy and occurrence counts stay unchanged without `<system-reminder>` wrapping.

```text
Turn entry
  query.entries = [...borrowReadOnlyRuntimeEntries()]   # O(n) pointer shallow snapshot
        |
        v
Each outer loop
  requestEntries = [...query.entries]                   # shallow expansion before requests
        |
        +-- output-limit --> commit partial assistant? → persist Continue → canonical and query append together
        +-- tool ---------> query = [...request, assistant, tool results]
        +-- Compact ------> query = compactResult.entries
        `-- normal completion -----> Guide / Stop Hook / Turn complete
```

Entries/messages/content act as immutable values after entering `MessageHistory` or query state. Synchronous immediate read-only use takes `borrowReadOnlyRuntimeEntries()`; cross-`await` query/Compact boundaries copy only array pointers without `toRuntimeEntries()` deep-cloning content. Provider projection is the sole necessary content-clone boundary before requests.

### Partial, Compact, and External Inputs

- With real text or reasoning, current assistants commit through existing step paths; before recovery exhaustion with both empty, no empty assistants append to canonical history or this round's requests. Fourth-exhaustion persistence error boundaries follow.
- `TurnResult.response` still returns only last real model responses without concatenating multiple partials into one string.
- Output-limit branches return to outer loops before Guide and Stop Hook. After recovery chains end normally, both resume existing behavior.
- During recovery, pending runtime commands, asynchronous project-memory updates, and new runtime-notice consumption pause, keeping `partial assistant → Continue` atomic sequences; Abort, Micro/Auto Compact, MCP/tools, projection, and token budgeting keep running.
- Micro/Auto/Reactive Compact uses current query entries. Compact boundaries and summaries persist immediately under existing rules; Continue enters post-compact entries with other history, and recovery counts do not reset from Compact. Manual Compact has no query inputs and keeps using canonical history directly.
- Compact recent-preserve keeps existing boundaries: ordinary assistants may enter preserved segments, while transcript error carriers with `info.error` do not enter provider history. On count exhaustion, real partials and error carriers persist separately, so Compact message-classification rules need no extension.
- Recovery chains count as atomic Turns: in-chain model, language, or output-style refreshes do not rewrite current rounds' request prefixes; if refreshes race turn-local Compact, Compact commits canonical history retaining already-refreshed canonical prefixes, making changes effective only in next independent Turns.
- Canonical transcripts still save each real partial assistant per request, and `TurnResult.response` still returns only last responses; display reduction occurs only in V4 ProductProjection. Only when `ModelComplete` explicitly carries `stopReason="length"` and `toolCallCount=0`, and next bodies sit in the same product turns visually adjacent to previous `assistantText`, does projection reopen original rows and append directly without newlines. Final rows' stable `rowId` stays unchanged, with message/action identities advancing to last assistants. Tools, reasoning, visible users, timelines, different product turns, non-`length`, and missing tool-call facts retain original segmentation.

```text
p1 text ─ ModelComplete(length, tools=0) ─ p2 text ─ ... ─ p3 text
   │                    same turn and adjacent                    │
   └──────── ProductProjection: same assistant row ──────┘

tool / reasoning / user / timeline / turn boundary
   └──────── ProductProjection: new assistant row
```

### Count Exhaustion and usage

When 4th responses still hit output-limit, no 5th requests send. With real text or reasoning, first commit them as ordinary assistants without `info.error` with real usage; then write separate error-only assistants and corresponding `step-finish` to Session transcripts under new message IDs. With wholly empty responses, write only error-only carriers. Carriers' `tokens` use all-zero placeholders, cannot become usage anchors, and enter neither live nor cold-hydrated provider history. They use existing assistant error structures directly: stable error codes in `error.name`, with `data.message/retryable/attribution` restoring error copy, UI recoverable, and provider sources without extending generic hydration rules. Request-level real usage still records through existing `ModelComplete` and usage observability. Existing `ModelError` / `TurnError` close-out then displays errors in realtime UI without appending `TurnComplete(success)`. Those errors terminate only current Turn commands without new `CoreErrorType`, ending Agent runtimes or interactive CLI processes, and error-display copy does not enter provider history. All output-limit reasons above uniformly use neutral copy `The model's response exceeded the output token maximum.`.

Recovery chains maintain no extra usage snapshots or absolute message cursors. Partial assistants with real text, reasoning, or tool calls commit with normalized `tokens` to canonical history and this round's requests; next requests keep using existing reverse scans starting from nearest valid assistant usage, locally incrementally estimating only subsequent Continue and other messages. Under Anthropic Messages, thinking-only partials delete at request-projection step one (see [Anthropic Reasoning History Replay](../apps/pixcode-cli/docs/design/v2/model/anthropic-reasoning-history-replay.md)), so reverse scans cannot see their usage and estimate from earlier valid assistant usage; thinking exhausting output caps is designed separately. Empty output-limit in the first three recovery intermediate states generates no assistant entries or transcript messages; on count exhaustion only the durable error-only assistants above remain. They overwrite no previous valid usage live or after cold hydration and enter no provider history; with real partials, ordinary assistants retain original usage while independent error carriers remain zero-usage. After recovery ends, Continue stays in history; before next independent user messages, nearest valid assistant usage remains the anchor and Continue counts only into subsequent local incremental estimation, requiring no re-anchoring or temporary-usage cleanup. Compact keeps determining effective baselines through post-compact entries' own assistant tokens without Continue-specific invalidation logic.

### Automation Evidence Boundaries

Continue automation splits into three layers by responsibility boundaries without copying the same state matrix to Desktop:

- Core runtime tests cover normalized/raw reasons, empty responses, text/reasoning partials, three-time caps, count exhaustion, partial-assistant/error-only-carrier separation, carriers' zero-usage/provider isolation and cold error recovery, streaming/non-streaming/tool priority, Abort, Guide/Stop Hook, external notices, Main/Subagent shared loops, and raw-compatible output-limit unified normalization to live/durable `length`.
- Compact focused tests cover Micro/Auto/Reactive retaining Continue (including preserved segments and cold recovery) and recovery counts not reset by Compact; existing Manual Compact tests keep proving canonical default paths.
- Agent E2E uses local scripted OpenAI-compatible providers through Bootstrap apps, real adapters, HTTP requests, SessionStore, and cold recovery, verifying exact Continue wire, no 5th requests, real partial and Continue persistence, exhaustion terminal durable error-only assistants, next Turn/runtime continuation, carriers not leaking into cold-recovery requests, and cold-recovery requests prefixed by pre-restart last requests (including Continue).
- E2E helpers must await asynchronous App creation and pass through `resume/sessionId`; cold-recovery assertions confirm session identities and original history, not merely that new requests lack Continue. Case-declared context/output caps must enter complete, valid Provider Registries, with output Option Maps writing real request bodies by protocol; Continue cases fix 100,000 context and 16,000 output, with ordinary-recovery and cold-recovery requests both verifying `max_tokens=16000` without helper generic-default overrides.
- ProductProjection focused tests verify live strict reuse predicates, accumulated bodies, final action/message anchors, and boundary negative cases; transcript hydration focused tests verify persisted `assistant.info.finish="length"` rebuilds identical cold results without injecting Continue users into events or protocols.
- Desktop OTC08 uses case-local provider replay, verifying three real main requests ultimately form one accumulated assistant DOM block; that pending manual-review case does not enter default conversation gates before promotion confirmation.
- Desktop OTC11 passes OTC09's same Markdown splice seam through Chat Completions and Responses API separately, verifying both standard protocols normalize to `length`, trigger identical Continue chains, and form one accumulated assistant DOM block.
- OpenAI-compatible adapter wire tests separately fix nonstandard Chat `finish_reason=max_tokens` corresponding to normalized `other` with `rawFinishReason=max_tokens`, avoiding Desktop standard-protocol cases confusing compatibility inputs.
- Anthropic wire tests add only exact copy after adjacent-user serialization; complete recovery loops are not copied per BYOK provider.

Continue forms no new user rows, protocol events, delivery states, or React special cases. Desktop `continuous` and mobile `replayable` consume the same server ProductProjection results; realtime `TurnError` generic mapping into existing product projection remains Bootstrap error-projection tests' responsibility.

## Derived Child Runtimes

Subagents inherit context-budget strategies fixed at parent runtime creation; after actual `childModelRef` determines, resolve corresponding models' `contextWindow` and `maxOutputTokens` from current runtime catalogs/overlays, then construct child runtimes with the same 32K fallback formula. Registry refreshes affect only subsequently created children; running children do not dynamically change budgets.

Ordinary workflow children and script workflow children create through parent main runtimes' `runtimeConfig`, likewise inheriting context-budget strategies fixed at parent runtime creation; they request no strategies from Host separately and do not hot-switch while running. This policy changes no other workflow-child lifecycles, model selection, or tool behavior.

## Context Exceeded Recovery

Adapters recognize provider-explicit over-context errors in Errors, `cause`, and standard JSON response bodies. Standard response bodies' `error.code` and `error.message` are both recognition inputs; outer `APICallError.message` alone cannot be read because compatibility layers often unify outer messages as `Bad Request`.

Currently only forms stably distinguishable from other 400/422 errors in official documentation or repositories are included:

| Source                           | Recognizable signals                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| OpenAI-compatible / Azure OpenAI | Existing context codes such as `context_length_exceeded`; or explicit token-over-limit copy `maximum context length` |
| Anthropic                        | `prompt is too long`; existing `model_context_window_exceeded` stop reasons/codes                                    |
| Google Gemini                    | `input token count ... exceeds the maximum number of tokens allowed`                                                 |
| Alibaba Cloud Model Studio       | `Range of input length should be [1, ...]`; `Total message token length exceed model limit`                          |
| account provider                 | Existing provider business code `1261`                                                                               |

Sources:

- [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create)
- [Anthropic context window overflow behavior](https://platform.claude.com/docs/en/build-with-claude/context-windows#context-window-overflow-behavior)
- [Azure OpenAI Chat Completions context error](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/models-sold-directly-by-azure)
- [Google Gemini CLI official repository issue #10199](https://github.com/google-gemini/gemini-cli/issues/10199)
- [Alibaba Cloud Model Studio error codes](https://help.aliyun.com/en/model-studio/error-code)
- [Mistral known limitations](https://docs.mistral.ai/resources/known-limitations)
- [DeepSeek error codes](https://api-docs.deepseek.com/quick_start/error_codes/)
- [MiniMax error codes](https://platform.minimaxi.com/docs/api-reference/errorcode)
- [Amazon Bedrock runtime errors](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_Converse.html)

OpenAI Responses with automatic truncation off promises only `400` on over-window without stable dedicated error content; Mistral likewise states only generic `400 Bad Request`, DeepSeek lists only generic `400 Invalid Format` / `422 Invalid Parameters`, and Amazon Bedrock gives only generic `ValidationException` / `400`. Those status codes cannot stably distinguish from other invalid requests, so no status-code fallback applies. MiniMax `1039` may also mean output `max_tokens` limits and does not directly classify as context overflow.

On hits, classify as `ModelContextExceeded` into core's at-most-once reactive compact per model-step retry chain; reopen only at next model steps after complete tool result batches:

```text
provider error
      |
      v
adapter context signal classifier
      |
      +-- miss --> original 400/422 classification
      |
      `-- hit --> ModelContextExceeded
                         |
                         v
                  reactive compact
                         |
                         v
                 replay current model step
```

That recovery path reuses compact modules' fast-backfill circuit-breaking without adapter-side second retry or compression states.

## Constraints

- Effective Model Config Option Specs declare output caps; execution chains compute request-level budgets from those caps, and ModelSelection saves no output budgets.
- Built-in generic Rules provide complete defaults; 32K as defaults may declare only in those Rules, never request-path fallbacks.
- Main requests, Target Completion Verification, Auto Compact, and Microcompact use the same effective values.
- Compact summaries equal Auto Compact reserves: `min(effective, max(21K, contextWindow × 8%))`.
- Provider field differences express only through current Effective Option Specs' `map` without changing generic budget results.
- All Option Maps execute at final JSON Request Body boundaries before official-version request safety validation.
- Only optional strategy is added to existing session runtime preferences protocols, defaulting missing to `preflight-v1`; no new public capabilities, Settings entries, or global environment variables.
- Non-output-limit empty-reply completion states, existing reactive compact counts, error recognition, and other automatic retries are unchanged.
- `legacy` retains only protocol-input compatibility without runtime algorithm branches.
