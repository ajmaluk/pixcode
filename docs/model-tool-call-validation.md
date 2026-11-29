# Model Tool Call Validation

## Background

A provider may return two different classes of problems:

- An empty tool name, for example `{ id: "call_x", name: "", input: {...} }`;
- An id and non-empty tool name exist, but final `tool-call.input` is malformed JSON or `null`.

An empty-string/whitespace-only tool name for a client-executed call cannot hit the registry, but when the call id can be closed it can still
generate a paired error tool result. This branch preserves the provider's original name, treats it as stable recovery behavior,
without guessing the real tool. When parameters are damaged, call identity is likewise preserved, generating a result through ordinary tool schema / lookup and letting the model recover within the
current run, rather than escalating the error into failure of the whole model request.

## Tool Identity

- This round recovers only client-executed calls where `typeof toolName === "string" && toolName.trim().length === 0`.
  The original empty or whitespace string must be preserved and must not be overwritten by wire / storage placeholders.
- When `toolName` is missing or a non-string such as `null`, a number, or an object, continue returning
  `invalid_model_response`. This is this round's scope choice and does not cover recovery of non-string tool names.
- Empty-string/whitespace-only names with `providerExecuted=true` continue returning `invalid_model_response`.
- Valid non-empty names continue to execute after trimming.
- A non-empty tool name enters existing tool lookup even when unregistered. When no tool is found, the model sees
  `<tool_use_error>Error: No such tool available: <name></tool_use_error>` (the internal error message remains `Tool not found: <name>`), and the runtime generates an `is_error=true` tool result paired with the original call id.
- Existing compatibility behavior for missing call ids is not changed in this ticket and cannot be conflated with malformed-parameter recovery.
  `generateText` continues using the existing `toolCallId ?? id ?? crypto.randomUUID()`; streaming adds no
  new id fallback. Empty names recover only when the current path already has a closable id.

Empty-string/whitespace-only names use the existing registry-miss lifecycle:

```text
provider final tool call (original name)
                 │
                 ▼
client-executed + name.trim()=="" + closable id
                 │
                 +-- normal finish --> forced registry miss
                                      +-- do not run Hook / permission / handler
                                      +-- same-id ToolCallError + error result
                                      `-- continuation after sibling batch closes
                 │
                 `-- stream interrupted before finish --> existing stream_recovery_interrupted_tool
                                       do not rewrite as a registry-miss error
```

Empty-name registry miss uses two explicitly separated error contents:

- UI/log error: `Model returned an invalid tool call: tool name is empty.`
- provider `modelContent`:
  `<tool_use_error>Error: No such tool available: ${rawToolName}</tool_use_error>`

Ordinary non-empty unknown tools and empty names use the same model-visible text: `<tool_use_error>Error: No such tool available: <name></tool_use_error>`.

### Unknown-Tool Suffixes

A suffix may follow the base sentence, placed before `</tool_use_error>`:
`<tool_use_error>Error: No such tool available: <name><suffix></tool_use_error>`.
The suffix has only one source: `describeUnavailableTool` (`core/src/runtime/helpers/runtime-tools.ts`),
judged in the following order, taking the first matching rule:

1. MCP tools: when the server is still connecting or unavailable, use the existing MCP status sentence (see `docs/mcp-async-tool-catalog-cache.md`).
2. `Grep` or `Glob` (exact same name):
   - This context has Bash:
     - ``. Grep is not available in this session — search file contents with `grep` via the Bash tool instead.``
     - ``. Glob is not available in this session — find files with `find` via the Bash tool instead.``
   - No Bash: `. Grep is disabled for this session.` / `. Glob is disabled for this session.`
   - The dash is U+2014. This rule precedes rule 3: with embedded search enabled, `Grep` and `Glob` are unregistered built-in tools.
3. Built-in tools (the name exists in `builtInTools`) not registered in this context:
   - Subagents (`taskType` is `subagent_child`): `. <name> is not available inside subagents. Complete the task with the tools provided and return your findings in your final response.`
   - Other: `. <name> is not among the tools available here. Continue with the tools you have.`
4. Exactly one registered tool matches case-insensitively: `. Tool names are case-sensitive: call <registered name> instead.`
5. Other cases have no suffix.

Fix reason: previously only MCP tools had suffixes. With wrong-case names (`read`), calls to removed `Grep`, or `Agent` calls inside subagents,
the model saw only `No such tool available`, did not know which tool to switch to, and easily repeated the same call. Suffixes are appended only in new results,
sent history is not rewritten, and `Tool not found: <name>` in UI and logs is unchanged.

## Provider, Persistence, and App Projection

Runtime assistant/tool-result history always saves the provider's original name. Only boundaries whose protocol requires non-empty values use
the fixed placeholder `empty_tool_name`:

| API format                | Assistant tool call              | Tool-result wire                       |
| ------------------------- | -------------------------------- | -------------------------------------- |
| `anthropic-messages`      | Original empty/whitespace string | `tool_result` carries no name          |
| `openai-chat-completions` | `empty_tool_name`                | Tool message carries no name           |
| `openai-responses`        | `empty_tool_name`                | `function_call_output` carries no name |

- Explicit `apiFormat` takes precedence; when format is missing, only `providerKind="anthropic"` preserves the original name, while other providers
  use `empty_tool_name`. Do not guess the protocol from a URL.
- `ToolPart.tool` saves `empty_tool_name`, and `ToolPart.metadata.providerToolName` saves the original name.
  Metadata existence must be judged with `providerToolName !== undefined`, not truthiness.
- Pending, running, completed/error, and streaming synthetic lifecycles all preserve the same top-level
  metadata. Hydration preferentially restores the original name, then lets the current provider format decide wire projection, so provider
  switching does not mistake a storage placeholder for the model's original name.
- App-visible product state silently filters only on structured empty-name recovery evidence, not merely by comparing the fixed placeholder string: in live
  `model.streaming`, no V4 `ToolCallRow` is generated when the original name is empty after trim; a persisted `ToolPart` maps to no
  legacy message tool part, cold-hydration tool row, or visible footprint only when `ToolPart.tool="empty_tool_name"` and `metadata.providerToolName` exists and is empty after trim. Filtering applies to both desktop
  continuous and web remote replayable.
  continuous and web remote replayable.
- Empty-name recovery calls do not publish `ToolCallScheduled`. The scheduler, registry miss, persisted `ToolPart`, provider
  error result, and continuation all remain unchanged; later `ToolCallError` / batch terminal events do not reverse-create
  product tool rows.
- `empty_tool_name` is not a reserved tool name. A bare `ToolPart.tool="empty_tool_name"` without the above metadata, and
  a live same-named non-empty call originally returned by the model, both execute and display as ordinary valid tool names. This way, when a built-in, alias, MCP, or plugin
  registers a same-named tool, no "actually executed but product-silent" identity collision occurs.
- App / remote mappers do not expose `providerToolName`; the public protocol and old sessions need no migration. When old data has no
  metadata, continue using `ToolPart.tool`, including displaying a bare `empty_tool_name` as an ordinary tool. Ordinary non-empty unknown
  tools do not pass through silent filtering and still show the existing terminal-error tool row.
- `tool_input_start` and `model.streaming` preserve the original empty name; the placeholder is used only at App / storage or OpenAI-compatible wire boundaries requiring a valid non-empty name.
  App / storage or OpenAI-compatible wire boundaries.

## Malformed tool input JSON

The adapter parses only the AI SDK final `tool-call.input`; streaming deltas are for display only. When AI SDK parsing fails, the final `tool-call`'s
`input` is the model's original emitted string (`invalid: true`), the same for streaming and non-streaming. The unified normalization rules are:

- `undefined`, missing input, an empty string, or a whitespace-only string -> `{}`, without recording a parse failure (whitespace-only is treated the same as an empty string, as no parameters given,
  without reporting "cannot parse JSON");
- For string input, strip at most one leading BOM, then use strict `JSON.parse`;
- JSON parse failure -> warn once (`recovery: "unparsed_marker"`) and return `{}` with a parse-failure marker (see below);
- A parse result of `null`, or native input of `null` -> warn once (`recovery: "empty_object"`) and reduce to ordinary `{}`;
- Other non-string values keep their original value for ordinary tool schema judgment;
- Do not perform partial JSON repair, trim tails, or add brackets to guess model intent.

```text
AI SDK final tool-call(input)
              │
              ▼
       Strictly normalize once
        │             │                    │
        : valid       : null               : JSON parse failure
        ▼             ▼                    ▼
   parsed input   warn + {}        warn + {} with parse-failure marker
        │             │                    │
        └──────┬──────┘                    ▼
               v                  Tool exists -> do not execute, return
       Ordinary tool lookup / schema    InputValidationError (unparseable JSON)
```

The parse-failure marker is a symbol key on `{}` (`markUnparsedToolInput` /
`readUnparsedToolInput` in `@pixcode/contracts`), with value `{ preview, length }`: `preview` is the original string's first 200 UTF-16 code units (removing a trailing high surrogate
if present), and `length` is the original string's UTF-16 length. Symbol keys do not enter JSON: provider requests, persisted tool parts, model-io,
protocol events, and logs all see `{}`, the same as before; the marker only follows the same input object in-process to the executor.

The executor first checks whether the tool exists (unknown tools still return `No such tool available`), then checks the marker; with a marker, before schema validation,
`validateInput`, hooks, and permissions, it returns a same-id `is_error=true` result and does not execute the tool:

```text
<tool_use_error>InputValidationError: <Tool> was called with input that could not be parsed as JSON.
You sent (first <n> of <len> bytes): <preview>
Common causes: unescaped backslashes in file paths (use / or \\), unescaped control characters, or truncated output. Retry with valid JSON.</tool_use_error>
```

`<Tool>` is the canonical tool name; `<n>` is the preview length; the text says `bytes`, while the count is actually UTF-16 code units.
`(use / or \\)` is two backslashes. The UI and log `error.message` is `Tool input could not be parsed as JSON`.
When DeferredToolCall's wrapped input fails to parse, the name is `DeferredToolCall` (`19-tool-search.md`).

Fix reason: previously, parse failure reduced to `{}` and followed ordinary schema: tools with required parameters reported "missing parameters" with the wrong reason, so the model would add fields and retry
without fixing escaping; tools without required parameters executed directly with empty input.

## Provider-visible input validation error

When first model input fails `inputSchema.safeParse`, the runtime formats the complete validation error
and returns an error tool result with the same tool call id:

```text
<tool_use_error>InputValidationError: ${formattedError}</tool_use_error>
```

Provider projection must preserve the following fields and values, without adding internal telemetry metadata:

```json
{
  "role": "user",
  "content": [
    {
      "type": "tool_result",
      "tool_use_id": "<original tool call id>",
      "is_error": true,
      "content": "<tool_use_error>InputValidationError: ...</tool_use_error>"
    }
  ]
}
```

That formatter first divides issues into four classes:

1. missing: `invalid_type` with a message containing `received undefined`;
2. unexpected: `unrecognized_keys`, with each key appended after the issue's own path (`a.b`, `a[0].b`);
3. wrong type: remaining `invalid_type`;
4. other: all remaining issues.

The exact line templates are:

```text
The required parameter `${path}` is missing
An unexpected parameter `${path}` was provided
The parameter `${path}` type is expected as `${expected}` but provided as `${received}`
The parameter `${path}` is invalid: ${message}
```

Paths join string fields with `.` and numeric fields with `[n]`, and an empty path outputs an empty string. Wrong type's
`received` is extracted from the issue message with `/received (\w+)/`, using `unknown` when extraction fails.
Other lines' messages remove a leading `Invalid input: ` (or the whole sentence `Invalid input`); beyond 500 code units, keep the first 500 and add
`... [+<remaining count> chars]`; with an empty path the subject is `The input`; with an empty message, `invalid_union` writes
``The parameter `${path}` matches none of the accepted forms`` and others write ``The parameter `${path}` is invalid``.

When any of the first three classes exists, output missing -> unexpected -> wrong type lines, followed by at most 20 other lines; when other exceeds 20 lines, add one line
`(<n> more issue not listed)` (writing `issues` when `n` is greater than 1):

```text
${toolName} failed due to the following ${lineCount > 1 ? "issues" : "issue"}:
${lines.join("\n")}
```

`lineCount` is the output's total line count. Fix reason: previously, when the first three classes existed, other errors in the same batch (range, format, enum)
were dropped as whole lines, so after fixing missing parameters the model had to err again; extra parameters inside nested objects wrote only the key, without showing which layer.

When none of the first three classes exists, return the complete Zod 4 error
message: the issues array uses zod's built-in English default messages (without setting a custom error map or locale)
and is serialized through `JSON.stringify(issues, replacer, 2)` with a bigint-to-string replacer.
The provider-visible formatter uses the complete issue list, unaffected by the internal log limit of retaining at most 20 errors.

First model input simultaneously has two existing boundaries: runtime normalization and provider JSON Schema:

```text
runtimeInputSchema.safeParse(zod 4)
       │
       ├── success ──> normalized input ──┐
       │                                  ▼
       │                     provider JSON Schema gate
       │                        │ success        │ failure
       │                        ▼                ▼
       │                  validateInput     JSON Schema issues ──┐
       │                  → hooks / permission                   │
       │                                                         │
       └── failure                                               │
             +-- readable issues exist --> runtime issues + provider supplement --+
             │                                                   ▼
             `-- no readable issues --> raw input --> JSON Schema gate (same as above)
                                                                 │
                                                                 ▼
                                               exact error modelContent
                                                                 │
                                                                 ▼
                                               same-id, is_error=true tool result
```

- When runtime parsing succeeds, validate the normalized input with JSON Schema; on failure, use JSON Schema issues.
- When runtime parsing fails with readable issues, before `validateInput`, hooks, and permissions, return
  `<tool_use_error>InputValidationError: ...</tool_use_error>`. A readable issue is an issue object with a `path` array, string `code`, and `message`.
  Issues follow runtime issues (order unchanged), with places where the provider schema is stricter than the runtime schema supplemented by JSON Schema
  issues:
  - When runtime reports `invalid_union` at a position and JSON Schema has no union failure at the same position (for example Skill's runtime schema
    is compatible with legacy field `name` while the provider schema has only `skill`), replace it with JSON Schema issues below that position;
  - Extra parameters (`unrecognized_keys`), plus missing parameters required by the provider schema without defaults and not reported by runtime, are appended afterward.
- When runtime parsing fails without readable issues, raw input enters the JSON Schema gate; if JSON Schema also passes, the original flow is preserved.
- Dynamic tools without runtime schemas (MCP, etc.) continue using complete JSON Schema issues.
- The JSON Schema validator checks two union forms: `anyOf` matches at least one branch and `oneOf` matches exactly one branch; failure of either reports
  `invalid_union`. When the same node writes both `anyOf` and `oneOf`, both are checked, both must be satisfied, and each reports its own `invalid_union`.
  Other keywords on the same node (`type`, `required`, `properties`, `additionalProperties`, etc.) are checked as usual.
  Unions and nullable fields generated by tool contracts are all `anyOf`. Fix reason: the validator previously recognized only `oneOf`; after tool schemas changed to `anyOf`,
  hook/permission-rewritten inputs and output validation relying only on JSON Schema no longer checked those fields; after union checking it previously returned directly, so other keywords on the same node
  were skipped, causing MCP schema nodes with "anyOf + required / additionalProperties" to be under-checked. `anyOf` in MCP tool schemas
  is also checked from this round onward; a missing required union field reports `invalid_union` (the same as zod 4), not a missing parameter. Later fix reason:
  when `anyOf` support was first written as "if `anyOf` exists, check only `anyOf`", a sibling `oneOf` in MCP schemas was skipped, letting non-contract inputs
  enter hooks, permissions, and MCP calls.

Fix reason: JSON Schema cannot check URL / regex formats, `exclusiveMinimum`, post-trim lengths, or cross-field rules. Those inputs previously
passed all the way through hooks and permissions (some even opened confirmation dialogs) and failed only at the handler's runtime parse, with the model receiving unwrapped raw ZodError
JSON. For example, `WebFetch {"url": "not a url"}` had to confirm before failing.

Those inputs no longer run PreToolUse hooks, so a hook's `updatedInput` cannot fix raw input failing the runtime schema (for example adding `https://` to a
scheme-less url). The order is the same as the target version: validate first, then run hooks.

Built-in tools' runtime schemas all use zod 4 (tool contracts in `@pixcode/contracts` and core use the same zod version), and runtime
issues' structure, messages, and order are exactly the target version's output, without converting structure or reordering. SuperRefine issues are output in the `addIssue` object's
key order, so `addIssue` in tool contracts is written in `code`, `path`, `message` order, the same as refine-generated issue order.
Fix reason: tool contracts previously used zod 3, and the executor first converted zod 3 issues into zod 4 structure, then paired them item-by-item with JSON Schema issues,
supplemented, and reordered them. Conversion covered only some issue types; when the JSON Schema side had parameter problems, runtime-only problems were not output, and array-boundary
order needed separate adjustment. After tool contracts switched to zod 4, conversion and pairing were deleted, retaining only the two provider-schema supplement rules above.

Semantic checks needing friendly text or error codes are written in a tool's `validateInput`, not in runtime-schema refine: runtime-schema failure
first returns the InputValidationError above, turning refine text into JSON. Moved from refine to `validateInput` in this round are Read's `pages`,
device files and binary extensions (01-read.md), SendMessage's whitespace-only `message`, and WebSearch simultaneously giving `allowed_domains` and
`blocked_domains` (13-websearch.md). Hook-rewritten input no longer passes through `validateInput`, so those three tools' handlers reject once more with the same check.
Rules such as AskUserQuestion uniqueness remain in runtime schemas and return as InputValidationError.

This way defaults and preprocess/transform semantics come from the actual parser and are not re-inferred in the JSON Schema validator;
the formatter consumes only one issue list (the issues selected above on runtime failure, otherwise JSON Schema issues).
Parameter-class errors still output classified as missing -> unexpected -> wrong type.

This contract corresponds only to the first schema failure of the model's original arguments. Tool-level `validateInput` executed after schema success
belongs to semantic/environment validation, and its failure content does not pass through the parameter-error formatter; REPL inner tool calls are independent call sites.
When a deferred tool has not yet been discovered by ToolSearch,
schema failure appends a discovery hint after the error body, inside `</tool_use_error>`, under the rules in
`apps/pixcode-cli/docs/design/v2/tool/19-tool-search.md`.

Input rewritten by a PreToolUse hook is validated once more with JSON Schema. On failure, the same formatter outputs itemized problems, with the result unwrapped
(the same as hook rejection):

```text
PreToolUse hook for <Tool> returned updatedInput that failed schema validation: <formatter output>
The tool input from the model was valid; the hook's rewrite of it was not.
```

Fix reason: previously there was only `Tool input failed inputSchema validation`, so the model thought its own input was wrong and would change input and retry.
After PixCode merges multiple hook results it does not know which hook a rewrite came from, so hook sources are not written.

This logic has no provider/model gate; all models supporting tool calls share the same branch, without model-specific judgments.

Live execution and cold recovery must project the same error content to the model:

```text
live ToolExecutionResult.modelContent
                │
                +--> current turn's provider history
                │
                └──> error tool part metadata.modelContent
                                      │
                                      ▼
                         resume / hydration provider history
```

- `ToolStateError.error` continues saving the general UI / log error and is not changed into a provider wrapper.
- An error result additionally saves it to
  `ToolStateError.metadata.modelContent` only when `modelContent` itself is a string; this round does not extend the structured-content persistence protocol.
- Hydration preferentially uses string-typed `metadata.modelContent`; old data, missing values, or non-string values continue
  falling back to `state.error`, without migration.
- `metadata.modelContent` is only for Agent cold recovery; when mapping App / remote messages it must be removed, without changing
  PixCode protocol or UI-visible tool metadata.
- Hydration does not reformat historical errors from the current tool schema, avoiding schema or formatter version changes rewriting
  what the model actually saw at the time.

## Data and Diagnostic Boundaries

- Original malformed strings/null must not enter provider-visible history, persisted tool parts, or structured warns;
  on JSON parse failure, the original string appears only as a 200-code-unit preview in the unparseable-JSON error body.
- Strings record only the real `inputLength`; native null records `inputType: "null"` without fabricating a length.
- Warns record `toolName`, `source`, parse error type, and recovery method, with each final malformed call
  recorded only once.
- streamText, generateText, and model-io reuse the same normalization result, avoiding secondary parsing, duplicate warns,
  or diagnostic content inconsistent with the runtime's actual input.
- The `tool-error.input` generated by AI SDK for invalid calls reuses the final call's normalized input by call id;
  raw malformed strings/null must not enter the runtime or model-io from `toolResults`.
- Model-io's structured `response.toolCalls` and `response.toolResults` record normalized `{}`,
  not raw malformed input.
- For empty-string/whitespace-only tool names, model-io, runtime history, and internal persistence metadata preserve original values;
  `empty_tool_name` produced by empty-name projection is used only at the non-empty boundaries above and must not flow back into registry lookup. A same-named non-empty string originally returned by the provider
  remains an ordinary tool identity and can undergo normal registry lookup.
- Lower-level provider raw evidence collection continues following existing collection and desensitization boundaries.

## Acceptance Criteria

- A client-executed empty-string/whitespace-only tool name generates a same-id `is_error=true` tool result, the model receives
  `<tool_use_error>Error: No such tool available: ${rawToolName}</tool_use_error>`, and the same turn
  continues requesting.
- Empty names force registry miss, with handler, Hook, permission, and `ToolCallStarted` all not running; ordinary
  non-empty unknown-tool text is unchanged.
- Anthropic assistant history preserves the original name; Chat Completions and Responses assistant
  tool calls use `empty_tool_name` only at wire boundaries, and none of the three tool-result wires carries a name.
- Normal streaming finish enters registry miss; stream interruption after final and before finish still returns the existing
  `stream_recovery_interrupted_tool`.
- Live/cold hydration both restore `providerToolName` and exact `modelContent`; App messages/snapshots
  do not materialize original empty names or placeholder tool rows with empty `providerToolName` metadata, nor expose provider original empty-name
  metadata. A bare `empty_tool_name` without that metadata displays as an ordinary tool; old sessions need no migration.
- Valid calls whose registered name or alias is exactly `empty_tool_name` normally publish streaming/scheduled/result lifecycles,
  execute handlers, and display in live/cold/legacy product states, without being harmed by empty-name recovery silence logic.
- Missing/non-string names, provider-executed empty names, existing id normalization, and general ToolCall Hook
  lifecycles are all unchanged.
- The 884-character malformed AskUserQuestion fixture outputs `input={}` (with a parse-failure marker), warns only once, and does not throw
  `invalid_model_response`.
- String `"null"`, native null, BOM, undefined, empty strings, and valid objects are all handled per the matrix above.
- Partial JSON is not repaired.
- Calls with JSON parse failure do not execute, generate same-id `is_error=true` unparseable-JSON errors, and issue the next model request in the same run;
  ordinary `{}` reduced from `"null"` and native null still follows schema: required-schema tools report InputValidationError, and tools accepting `{}` execute normally.
- Unregistered but non-empty tool names generate same-id `Tool not found` error results (the same on JSON parse failure).
- After malformed, normal, and unknown calls in a parallel batch all close, enter the next model request.
- Provider-visible next-round messages use `tool_use.input={}` and paired
  `tool_result.is_error=true`; the original string appears only as a 200-code-unit preview in the error body, and cold recovery reads the same persisted body.
- First schema failure's `tool_result.content` uses the complete
  `<tool_use_error>InputValidationError: ...</tool_use_error>`; it must not degrade to
  `Tool input failed inputSchema validation`.
- After session recovery, the same persisted string provider content is still used; when an old session lacks that metadata,
  existing `state.error` continues to be used.
- Missing, unexpected, wrong type, and non-parameter fallback order, line breaks, singular/plural forms, paths, and
  Zod 4 JSON messages are all verified byte-for-byte against source goldens.
- On runtime parse failure, issue order matches the runtime parser, with provider-schema-supplemented issues afterward;
  cover at least the two production-schema classes regex + sibling bound and field refine + sibling enum, plus the three supplements extra parameters, provider-only missing parameters,
  and runtime union replaced by provider issues.
