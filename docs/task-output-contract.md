# TaskOutput Tool Contract

## Scope

- This specification covers only provider-visible `TaskOutput`, compatibility aliases, runtime-state reads, output projections, and completion-notification deduplication.
- It adds no `TaskCreate`, `TaskList`, `TaskGet`, `TaskUpdate`, `remote_agent` runtime, or ToolSearch/deferred-loading infrastructure.

## Provider-visible contract

Providers receive only one canonical tool:

```text
TaskOutput
```

The following names serve only as local invocation aliases and do not re-enter provider tools:

```text
AgentOutputTool
BashOutputTool
AgentOutput
BashOutput
```

The provider-visible description must equal verbatim:

```text
DEPRECATED: Background tasks return their output file path in the tool result, and you receive a <task-notification> with the same path when the task completes.
- For bash tasks: prefer using the Read tool on that output file path — it contains stdout/stderr.
- For local_agent tasks: use the Agent tool result directly. Do NOT Read the .output file — it is a symlink to the full subagent conversation transcript (JSONL) and will overflow your context window.
- For remote_agent tasks: prefer using the Read tool on the output file path — it contains the streamed remote session output (same as bash).

- Retrieves output from a running or completed task (background shell, agent, or remote session)
- Takes a task_id parameter identifying the task
- Returns the task output along with status information
- Use block=true (default) to wait for task completion
- Use block=false for non-blocking check of current status
- Task IDs can be found using the /tasks command
- Works with all task types: background shells, async agents, and remote sessions
```

The input schema is a strict object:

| Field     | Provider schema                                                                | Runtime                                                                             |
| --------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `task_id` | required string, `The task ID to get output from`                              | Empty strings report `Task ID is required`                                          |
| `block`   | required boolean, default `true`, `Whether to wait for completion`             | Defaults still fill when omitted; additionally accepts strings `"true"` / `"false"` |
| `timeout` | required number, default `30000`, min `0`, max `600000`, `Max wait time in ms` | Defaults still fill when omitted; unit milliseconds                                 |

Provider `input_schema.required` is fixed as `["task_id", "block", "timeout"]`. Among them, `block` and `timeout` simultaneously retain runtime defaults; required constrains model-generated wire input, while defaults continue supporting local aliases, historical calls, and manual calls.

The tool is read-only, concurrency-safe, and needs no approval. It declares no deferred-loading (`shouldDefer`); PixCode currently implements no ToolSearch discovery mechanism.

Provider-facing input errors split into two layers:

- Missing `task_id` fields or wrong field types: follow general initial schema validation, returning `<tool_use_error>InputValidationError: ...</tool_use_error>` marked `is_error:true`.
- `task_id` is an empty string: return `<tool_use_error>Task ID is required</tool_use_error>` marked `is_error:true`.
- `task_id` is non-empty but absent from the registry: return `<tool_use_error>No task found with ID: <task_id></tool_use_error>` marked `is_error:true`.

The latter two are returned by `TaskOutput` `validateInput` after initial schema validation and before `PreToolUse` as `{ result:false, errorCode:1|2, message }`. On failure, do not run `PreToolUse`, permission judgments, handlers, or `PostToolUseFailure`. Executors do not recognize specific tool names and only uniformly assemble failure results and end tool events; provider-facing `modelContent` uses `<tool_use_error>`, while UI, logs, and structured errors retain original messages without tags.

Handlers still recheck registries before actual reads, covering races where tasks delete or hooks modify inputs after validation; this defensive check does not change normal task read and wait paths.

## State and Notifications

`RuntimeTaskRegistry` is the sole source of task existence and state:

```text
running / pending + block=false -> not_ready + current task
running / pending + block=true  -> poll every 100ms
                                   terminal -> success + current task
                                   timeout  -> timeout + latest task
                                   removed  -> timeout + task:null
terminal                         -> success + current task
```

- Initial lookup misses: `No task found with ID: <task_id>`.
- `block=true` emits one standard `ToolCallProgress` before waiting. PixCode reuses existing progress schemas without new TaskOutput-specific Protocol fields; this internal projection does not affect provider-visible results.
- `timeout=0` does not sleep and directly returns current snapshots.
- Abort throws AbortError.
- Terminal output projections atomically write `notified:true` only after success; projection failures or aborts must not consume notification claims.
- Completion-notification enqueueing likewise checks and writes `notified`, guaranteeing TaskOutput vs completion races produce at most one `<task-notification>`.

## Output Sources

- `local_bash`: semantically prefer active shell task output stdout and stderr joined by single `\n`; when unavailable, read task output files; `exitCode` comes from execution results.
  - New Bash tasks write stdout/stderr directly to the same canonical output file; for flags, soft limits, and lifecycles, see `docs/bash-background-parity.md`. Running TaskOutput still reads at most 30000 bytes from offset 0, without front-omission notices or new environment-variable overrides; when files are unavailable, fall back to execution-result inline text / progress tails. Terminal states or unavailable active snapshots follow general task output file reads, reading at most the last 8 MiB.
  - Root shell exit settles immediately, without waiting for descendants to close output handles. Registry terminal states do not promise file stability, and descendants may keep writing; re-queries can read late content without reactivating tasks or resending completion notifications. After heads exceed budgets, repeated running queries may retain identical content; latest progress comes from Bash bounded tail reads.
  - Framework error and timeout/cancel text may still exist in structured stderr. TaskOutput appends it after canonical command output; because canonical files exclude that text, do not describe those files as complete merged output in that case.
  - Historical split-path snapshots can still read stdout then stderr, but when two different files jointly form results, add no merged artifacts and do not disguise either single-stream path as `Full output`. Oversized text goes to TaskOutput's own 100000-character persistence boundary.
- `local_agent`: terminal states prefer Agent result content blocks joined by single `\n`; otherwise read task output files. Missing output files do not affect task existence or state.
- Other registered PixCode task types: read general output files recorded in registries.
- Output-file read failures or absence return empty strings.
- General and terminal output files read at most the last 8 MiB; when omitting fronts, add `[NKB of earlier output omitted]\n`. Running Bash uses the independent file-head read rules above.

`TASK_MAX_OUTPUT_LENGTH` defaults to `32000` characters, maximum `160000` characters; parse with decimal `parseInt`, so strings with valid numeric prefixes take effect by those numbers; empty, unparseable, or non-positive values use defaults. Over-limit output must become:

```text
[Truncated. Full output: <task-output-path>]

<retained tail>
```

When effective limits are at least prefix lengths, prefix plus tail total characters equal effective limits. When effective limits are smaller than prefix lengths, retain original negative `slice` boundary behavior without extra correction.

## Provider-visible result

Ordinary results are plain text. Blocks separate by two newlines without XML escaping:

```text
<retrieval_status>success|not_ready|timeout</retrieval_status>

<task_id>...</task_id>

<task_type>...</task_type>

<status>...</status>

<exit_code>...</exit_code>

<output>
...
</output>

<error>...</error>
```

- When `task` is `null`, output only `retrieval_status`.
- Output `exit_code` only when values are not `null` / `undefined`.
- When `output.trim()` is empty, omit entire output tags; body text uses `trimEnd()`.
- Output `error` only when truthy.
- Prohibit outputting `description`, `prompt`, `result`, `output_file`, `truncated`, or JSON wrappers.

When mapped complete text exceeds 100000 characters, save complete text as `text/plain` (local artifacts use `.txt`) and return `<persisted-output>` envelopes to providers; persistence failures retain original text. PixCode general `resultBudget` must not rewrite TaskOutput text again.

## UI display projection

UI-specific cards use independent completed tool metadata, without parsing or rewriting the provider-visible text above:

- `task_id` reads tool input directly.
- Core generates `task_output` display from handler results, retaining only `retrievalStatus`, optional `taskStatus` up to 64 characters, optional `output` up to 2000 characters, and optional `truncated`.
- Output uses `trimEnd()` then retains the first 2000 characters; blank output does not enter display, while partially read running output can display.
- Display excludes task type, description, error, prompt, result, output paths, and provider XML; those fields also do not enter card summary bodies or expanded content. Real tool execution failure reasons enter `ToolLayout` general failure-state tooltips only through `context.errorText` formed by `ToolCallRow.error`, allowing user hover/copy without writing back to `task_output` display.
- Display enters shared UI through existing completed metadata and V4 `ToolCallRow.display`; old records lacking display show only task ids and general tool lifecycles, without XML/JSON fallbacks or persistence migrations.

This projection serves only rendering components shared by desktop, ordinary Web, and mobile remote control, without changing TaskOutput handlers, state machines, provider adapters, or desktop continuous / web remote replayable delivery semantics.

## Acceptance

- Provider tool names, descriptions, and input schemas exactly equal the golden values above.
- Both provider adapter paths pass TaskOutput result text verbatim.
- Running Agents return `not_ready` and `running` even without output files yet.
- Both race orders between TaskOutput terminal reads and completion notifications produce exactly one notification.
- Default, maximum, illegal, numeric-prefix, and smaller-than-truncation-prefix `TASK_MAX_OUTPUT_LENGTH`, 8 MiB file tail reads, and 100000-character text persistence all have focused tests.
- Bash focused tests must cover canonical output files, running fixed 30000-byte file-head reads, still-running projections after timeouts, inline/tail fallbacks, framework stderr, historical split-path compatibility, and real `Full output` paths corresponding to canonical files.
