# Model-IO to Anthropic Messages Trajectory conversion tool

Status: Complete

## background

`tools/prompt-trajectory derive` currently only supports `trajectory.jsonl` recorded by prompt-trajectory itself. The PixCode CLI runtime will also output the real `model-io-*.jsonl` under `~/.pixcode/cli/debug` or `~/.pixcode/cli/rollout`, in which the request body may be delta compressed according to the previous model-io record and contain sidecar requests such as `session_title`.

In order to review the prompt that the entire main session finally sends to the provider, it is necessary to convert a complete model-io session into a single request trajectory in the Anthropic Messages format, instead of exporting each model-io request separately.

## Target

- Added prompt-trajectory reusable command to generate trajectory JSON in Anthropic Messages format from PixCode `model-io*.jsonl`.
- By default, only main session requests with `querySource === "main_turn"` are included, excluding sidecars such as `session_title`.
- Before conversion, expand model-io delta in the order of the original files, and then filter the querySource to avoid sidecar insertion causing the main session to be misjudged as non-incremental.
- Output `anthropic_trajectory.json`, which can be used to directly review the final provider-visible messages of the entire main session.
- Also reuses existing derive manifest/trajectories output to facilitate checking for `non-incremental-change` splits.

## non-target

- Sidecars such as subagent, compact, web_search_tool, etc. are not merged into the main session trajectory by default.
- No new production runtime dependency is added; this capability only belongs to the `@pixcode/prompt-trajectory` testing tool.
- Do not change the runtime model-io record format.

## Command Contract

```bash
pnpm --filter @pixcode/prompt-trajectory model-io -- \
  --input ~/.pixcode/cli/debug/model-io-<session>.jsonl \
  --out tools/prompt-trajectory/out/<run>
```

Default behavior:

- Use `main_turn` when `--query-source` is omitted.
- `--input` required.
- `--out` required.

Output:

- `anthropic_trajectory.json`: the first Anthropic Messages request body that derives trajectory. When the main session has no split, it is a complete single trajectory.
- `manifest.json`: inherit existing derive manifest.
- `trajectories/*.openai_request_body.json` and `trajectories/*.anthropic_request_body.json`: Inherit existing per-trajectory debugging products.

### ToolSearch composition mode

`model-io` and `derive` optional `--ignore-tool-search-changes`, turned off by default, only used for providers
Already responsible for offline trajectory synthesis during tool change processing. Top-level `tools` does not participate in continuity comparison; this switch only relaxes
ToolSearch projection differences in messages do not modify production requests, logs, cache policies, or session persistence.

```text
Original request (unchanged) → compare copies ignoring ToolSearch projection → continuity determination
                                                ↓
                        Synthetic snippet uses last real request + last reply
```

- Ignore the original `tool_result.content` array corresponding to the real `ToolSearch` callID when comparing
  `tool_reference` and two precise placeholder texts: `[Tool references removed - tools no longer available]`,
  `[Tool references removed - tool search not enabled]`. Reference additions, deletions, restorations, and sequence changes are not segmented.
- Ignore the independent ToolSearch new, removed, and restored directory `system-reminder` blocks in user messages when comparing;
  Identify the Native/Local current copy and the connection reason copy in the old log, and retain other reminders and user texts.
  Announcement-exclusive messages may be omitted from comparison copies; regression uses the current announcement generator output to verify the identification rules.
- Ignore `Tool loaded.` derived after a batch of successful ToolSearch results with native references when comparing, for each valid result
  Corresponds to at most one prompt; parallel results and adjacent user merging forms are supported. Normal text, other tool output, failure or
  The text with the same name after the unquoted result is still strictly compared, and the exported content continues to retain the hint in the last real request.
- ToolSearch's callID, call name, input, result error status, normal result text, and other tool results,
  The historical changes of thinking, normal text, Continue and compact are still strictly compared. Not universal. Ignore all tool messages.
- The switch only affects the comparison; the exported content still uses the last real request of the fragment, retaining its tools, references, announcements,
  Placeholder text and final response, no merging tool schema, no reviving filtered historical references, no forging calls or results.
- manifest only records `ignoreToolSearchChanges: true` when enabled, and the default output contract remains unchanged. Synthetic products
  Does not mean round-by-round wire is the same or cache hit; the original model-io/ledger continues to be the round-by-round source of truth.
- Return to cover the default strict segmentation, remove/restore merge after opening, announce migration, mixed text/reference order preservation,
  call/result identity and non-ToolSearch negative examples, thinking completion, delta/sidecar, CLI two entries and file output.

## Acceptance

### Continuity Determination (2026-09-12)

`non-incremental-change` indicates a non-incremental change in the recorded content and does not indicate runtime cancellation or provider
Cache miss. The only source of truth for continuity is the adjacent request after delta is expanded; response only supplements the reply to that request.

```text
Original model-io → Expand all delta → Filter by querySource
                                      ↓
Previous request + response summary ← corresponding complete assistant in next request
                                      ↓
Continuity comparison → complete trajectory / real rewritten segment
```

- text/toolCalls of model-io response is a lossy summary and does not contain the full structure and signature of the thinking block.
  The next request retains the prefix of the previous request, and the following assistant removes thinking/redacted_thinking and is replaced with
  When the full text of the abstract is consistent, use the real assistant to complete the previous reply, leaving the thinking and signature intact.
  Do not fabricate provider blocks or signatures from reasoningText; the existing summary export is inherited when no subsequent requests are made.
- Only the user at the end of the previous sequence is allowed to append blocks while keeping the original content block intact; the rest are
  message attributes must be consistent. No rewriting, deletion, rearrangement, role change or non-final message expansion of the original block will be accepted.
- thinking, signature, body, tool input/result and reminder that have appeared in the real request are all involved
  Strict comparison. Only existing cache_control drift is ignored during comparison, and the final product retains the original value of the latest request.
- Retain real compact and history rewritten segments; do not change runtime, provider requests, cache, permissions,
  desktop continuous or mobile replayable behavior. Re-parsing the history file does not request the model or write the session library.
- Regression covers complete thinking/signature, redacted thinking, sidecar/delta, user appending at the end and negative examples;
  After the real sample is re-exported, the latest request and all inserted reminders are compared one by one.

- Can read real PixCode model-io JSONL.
- Can correctly expand `bodyMessagesKind: "delta"` / `bodyMessageOffset` compression.
- `session_title` requests will not enter the default main trajectory.
- The append-only full continuation in main_turn will not be misjudged as `non-incremental-change`.
- Single test covers delta expansion, sidecar filtering, and Anthropic Messages output files.

Verify command:

```bash
pnpm --filter @pixcode/prompt-trajectory exec node --import tsx --test 'tests/*.test.ts'
pnpm --filter @pixcode/prompt-trajectory typecheck
pnpm --filter @pixcode/prompt-trajectory exec oxlint --no-ignore src tests scripts
```
