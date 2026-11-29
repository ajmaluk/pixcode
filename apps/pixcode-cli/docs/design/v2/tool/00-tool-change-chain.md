# Tool Change Chain Spec

The tool schema, order and description are fixed bytes (the tools section bytes enter the cache prefix): the tool JSON Schema in `@pixcode/contracts` is composed of
`toToolJsonSchema` is generated. For the rules, see "Tool JSON Schema Generation" below; the session control tool in core and ReadTopicResource are directly called
zod's `toJSONSchema` and ReplyToChannel's input schema are handwritten. The order of attribute declaration remains unchanged; ToolSearch enters the schema through the same entrance.
SendMessage and ToolSearch enter the tool list sorted by name; tools outside the list are listed after the list in registration order;
MCP tools (names starting with `mcp__`) are sorted last by name, and the order has nothing to do with the server connection order. Names are always compared according to en-US rules.
The order is independent of the language setting of the process (the tools segment bytes remain unchanged when the language setting is restored in the same session). WebSearch
The description does not include the actual month. Bash/Read/Skill/WebFetch/Agent is described as fixed text and only describes the supported capabilities.
(fork/backend/directory scope skill, signature line, Jupyter, teammate/cross-session, worktree, etc. are not supported and do not appear in the description).
Only the request projection is changed, not execution, permissions, or persistence; the tools section cache of the first request is invalidated once after the upgrade.

Tool result text (2026-10-18): Read deduplication only compares the most recent Read view of the file; empty content warnings are distinguished by read results;
The page length of some views is estimated proportionally, and the prompt is changed to the `read_truncation_notice` attachment, which is ranked after the batch of tool results;
Unknown tool names are unified as `<tool_use_error>Error: No such tool available: X</tool_use_error>`;
Other tools give the original text of the model incorrectly (retain line breaks, and retain the beginning and end if it exceeds 10,000 characters); Bash failure results in truncating the beginning and end, and not placing it on the disk.
The copywriting of the timeout transfer to the background describes the timeout seconds. Only the visible text and projection of the model are changed, and the tool schema, permissions, events and UI remain unchanged;
Sent history is not rewritten, only newly generated results use the new text. See 01-read.md, 04-bash.md for details.
The summary of SendMessage is changed to optional and long truncation; the background line of the Agent description is added with the sentence "Never fabricate or predict a pending agent's results..."
(PixCode runs in the foreground by default, and only this line is required for background instructions). The cache will be invalidated once after the tools section is upgraded; see 07-subagent.md for details.
The text of the background agent final state notification and the structured result of `originMeta.subagentResult` are shown in 07-subagent.md; the App does not parse the summary text.
The "Execution Failed" hover of the Agent card still only displays the original text; it only affects newly generated notifications, and the sent history is not overwritten.

- Capsule single-item stop Agent: model visible `Agent`/`TaskStop` schema unchanged; runner in subtask start event
  Provide the real task and current execution identity. V4 `subagents.running.stopControl` only projects the current runtime to be operable.
  Capability, cold recovery must not be rebuilt from historical agentId. App's `stopSubagent` command is verified by the parent session runtime to verify ownership,
  To execute the identity and running state, call the original `SubagentPort.stopTask`; the front-end return to the original tool calls the stop result and does not send background notifications.
  Killed notifications are kept in the background. Late Stop cannot stop new executions of SendMessage for the same agentId, completion/stop only commits
  A final state. Failure to stop product writing must not block target cancellation and final state events. After the event is closed, the original
  File error. The UI only displays explicit capabilities and no longer guesses from backgroundWorks; the details list does not add an entry.
  See the root directory `docs/subagent-session-directory.md` for end-to-end behavior.
  Runtime verification (2026-10-20): Bash timed out `timedOutAfterMs` in the background allows decimals like input `timeout`;
  SendMessage has only blank messages, which are judged as input errors before hooks and permissions (child only receives message), and the model receives `<tool_use_error>message must not be empty</tool_use_error>`. The provider schema and tools section bytes remain unchanged.
  Tool Hook context (2026-10-21): additionalContext returned by `PreToolUse` / `PostToolUse` / `PostToolUseFailure`
  No longer spelling tool_result. The executor writes each context as `<Event>:<ToolName> hook additional context: <context>`
  (For example `PreToolUse:Bash hook additional context: …`), put in `ToolExecutionResult.hookAdditionalContexts`;
  Settlement writes each item as a `tool_hook_context` attachment, which is arranged after this batch of tool results and before other batches of prompts, and is grouped in the order of tool results.
  The Pre of the same tool is first, multiple Hooks are not merged, and multiple lines are retained as they are. tool_result only contains the original text of the tool: it is the same error text when it fails and when there is no Hook.
  Hook text also does not account for tool result budget. Under MCS, these attachments and other attachments in the same batch are combined into the same system; under non-MCS, the projection is based on the normal user side.
  Attachments are persisted and their positions remain unchanged after resume. The `tool_call_result` event and App tool card no longer contain Hook text; official CUA frame credential filtering remains.
  The Memory background loop (Extraction, Dream) uses the same `toolBatchModelEntries` to generate this batch of entries, and the batch prompts are delivered as usual;
  Its executor is not configured with hooks, so there is no Hook context (see [Memory](../memory/README.md)).
  If a single context exceeds 10,000 characters, it will be downloaded first, and only the `<persisted-output>` shell will be placed in the attachment; if the download fails, it will be cut off to 10,000 characters and the reason will be attached.
  (For rules, see hooks.md "Aggregation Rules").
  Hook event of error result: when the handler returns normally but the result is an error result (`isToolOutputError`, `tool/executor/errors.ts`,
  The same judgment as `is_error` of tool_result: Bash non-zero exit, timeout, cancellation according to command semantics, MCP `isError: true`),
  The executor only runs `PostToolUseFailure`, `error.message` is the tool_result text seen by the model, and the attachment title is
  `PostToolUseFailure:<ToolName> hook additional context:`. tool_result bytes, `is_error`, `ToolCallResult` events and UI unchanged
  (hooks.md "Definition of Failure").

## Skill result workflow tool is not activated prompt (2026-11-21)

Only change the model visible text of `Skill` tool results, and only in one case: the dynamic workflow mode of the session is onDemand, the tool surface has not been activated,
The loaded skill name is `dynamic-workflows`. At this time, the result will have a fixed English prompt before `<skill_content>`
(`DYNAMIC_WORKFLOW_TOOLS_DEFERRED_NOTICE`, core `tool/handlers/skill.ts`): When the workflow tool loads this skill
Not yet enabled, do not call them, do not use Agent instead, ask the user to send a message starting with `/workflow`. Child runtime(`taskType` is
`subagent_child`, `workflow_child`, `nested_workflow_child`, that is, Agent sub-agent and `/expert` and other workflow child sessions) get another section (`DYNAMIC_WORKFLOW_TOOLS_DEFERRED_SUBAGENT_NOTICE`): its tool surface is created from the parent session
Copied, there is no `/workflow` entry, so I am only told that workflow cannot be run here, and the restrictions are reported to the parent agent, without any promise that the tool will appear. See the root directory for reasons and complete rules.
`docs/dynamic-workflow/launch.md` "On demand: activation".

Link: runtime (`helpers/runtime-tools.ts`) → executor options/deps → `ToolExecutionContext.getDynamicWorkflowToolSurfaceDeferral`
(Synchronized read-only probe, returns `none` / `session` / `subagent`) → handler. `dynamicWorkflowEnabled !== false && !dynamicWorkflowToolsActivated`
When it is not established, it is `none`. When it is established, it is determined by `taskType`. Whether it belongs to the sub-runtime, `subagent` and `session`; read the same as the registration gate.
Runtime status, no new status, configuration or environment variables are added; no prompt is given when the probe is absent. Tool name, input/output schema (output is still a string),
Description, permissions, Hooks, events, persistence, and V4/UI projection remain unchanged, and the tools section, system prompts, and skill list bytes remain unchanged. `maxOutputBytes` and
`resultBudget` plus the number of bytes of this prompt, the skill text attached to the upper limit will not be cut off. The prompt does not activate the tool surface, but the skill gate still counts this call as
"Loaded". Only newly generated results are affected, and sent history is not overwritten. Return: core `skill-tool.test.ts` (probe three-state and other skills),
bootstrap `dynamic-workflow-on-demand.test.ts` (DWG-09).

## node_repl No progress prompt to cancel (2026-11-20)

Only change node-repl-host internal: delete `no-progress-guard.ts` and its call in `tools/call(js)`, `js` result returns
Output `toMcpRunResult` as it is, without appending "You may end this turn." or writing `no-progress hint` stderr.
Schema, permissions, timeout, isError, image order, core's model-anomaly and UI/V4 projection remain unchanged.
Host behavior changes, node-repl-host upgraded to 0.7.1 (package, manifest, seed definition, SEA manifest, serverInfo).
The reasons for revocation and remaining risks can be found in the root directory `docs/mcp-stateless-node-repl.md` "No progress prompt".

## Windows Git Bash installation discovery (2026-11-19)

Setup candidate/CLI Existing parsing entry → Node-only shared finder → Existing selection/provider mapping.
Only the installation source is expanded, and the missed detection of the quoted PATH and the early termination after the first Git without Bash is fixed; see the installation source and failure continuation rules.
[Bash Effective Shell Snapshot](../../../../../../docs/runtime-tools/bash-effective-shell-snapshot.md#bash-effective-shell-snapshot).
It is found that asynchronous IO is used, and await is performed at the boundary of initialization and execution preparation; no new detection opportunities are added, and setting selections, snapshots/cache, etc. are not changed.
Permissions, environment notices, tool schemas, prompts, or protocols. Regressions are tested on existing CLI execution; App list is accepted with repeatable runtime scenarios.
CR-01 Tighten the discovery boundary: delete global Scoop/system disk `tools\\git` without explicit installation clues to prevent layout forgery from directly expanding automatic execution sources; retain user directories and clear clues, and do not treat the three-file layout as a trust check.

## Windows fallback shell press CMD statement (2026-11-17)

Bash selection → Execute → Permissions/Guarded → Environmental Notice: When Windows cannot find Git Bash, selection is made by
`legacy-shell` / `system shell`(none path,none provider, the execution layer reads separately `ComSpec ?? cmd.exe`) changed to
`dialect=cmd`, `path=ComSpec ?? cmd.exe`, auto-detected selection of display name `cmd.exe`; the display name of manually selected CMD is also determined by
`CMD` changed to `cmd.exe`. The startup form remains unchanged. The permission chain is processed by `cmd`: read-only judgment and prefix rules are the same as before. Guarded starts by pressing CMD.
The syntax matches dangerous commands (originally `unsupported` is directly allowed), and adb access only uses CMD syntax. Environmental notices are placed when the Shell is `cmd.exe`
CMD rules are put into shell line brackets (both the complete block and the update that swaps into `cmd.exe`, see [meta-user-context](../loop/meta-user-context.md)). Tool name, schema, description and
The App protocol remains unchanged; the tools segment bytes remain unchanged. The `pixcode.command_execution.shell_kind` of agent trace is changed from `other` to `cmd` for these users
(Same as hand-selected CMD). The permission code handles the branch retention of Windows `legacy-shell` (Windows will no longer be produced and will be cleaned up separately).
See [Bash Effective Shell Snapshot](../../../../../../docs/runtime-tools/bash-effective-shell-snapshot.md) for the rules and reasons.

## Git workflow reading disables external diff with textconv (2026-11-16)

Fixed diff argv for workflow `git.diff` / `git.changedFiles` with `--no-ext-diff --no-textconv`,
Avoid read-only query startup transformation commands in Git configurations, and the output maintains the original file content. The two are independent external command channels,
Just disabling external diff will still execute textconv. Input validation, path scope, permissions, Hooks, events, persistence and
V4/UI wrappers are unchanged; Bash commands explicitly executed by the user are not overridden. The isolation temporary warehouse verification script for regression is not executed and the original text is returned.
And update the workflow driver's argv assertion. For public constraints, see [Git child process safe calling convention](../../../../../../docs/git/architecture.md#git-child process safe calling convention).

## iOS project found that the list does not execute (2026-11-16)

`ios_discover_project` only scans projects, workspaces, existing `.xcscheme` file names and static bundle IDs,
No longer starts `xcodebuild -list -json` to avoid executing project-controlled `Package.swift` when summarizing the project.
Dynamic scheme enumeration is moved into existing build tools, and explicit scheme enumeration is skipped; the build description specifies project code execution.
The tool name, input/output fields, permission mode, Hooks, events, persistence and V4/UI packaging remain unchanged; only the description and new call results are updated.
Static results may lack automatically generated schemes, disallowing implicit execution of builds to complement discovery results.
For specifications and regression boundaries, see [iOS Project Static Discovery](../../../../../../docs/ios-simulator-project-discovery.md).

## Bash front desk manager sleep intercepts and describes three texts (2026-11-15)

Bash's `validateInput` rejects foreground commands whose first top-level subcommand is `sleep N` (N ≥ 25 seconds), errorCode 10, model receives
`<tool_use_error>Blocked: standalone sleep N. …</tool_use_error>` (`is_error: true`). See rules, text and skip conditions
04-bash.md "Foreground sleep interception": `run_in_background: true`, the execution port does not support the background life cycle, the shell is `cmd` or
Released when `legacy-shell` is used,
Both the main session and the subagent intercept. To this end, add optional `executionPort` and `bashShellSelection` to `ToolInputValidationContext`,
executor is passed the same value as handler. Rejected call
Does not run the PreToolUse hook, does not request permissions, and does not start the process; the App tool card displays the original error text (without labels), which is the same as other `validateInput` rejections.

Three changes have been made to the Bash description (at the end of 04-bash.md "Prompt Constraints"): one line of cd specifies the continuation rules (the behavior of cd remains unchanged); one line of `run_in_background`
At the end, add a description of the rejection of the front-end sleep; add a GitHub `@name` notification reminder to the Git section. No signature line. The cache is invalidated once after the tools section is upgraded;
Sent history will not be overwritten.

## The error result mark is persisted with the completed part (2026-11-15)

When the tool returns normally but the output is an error result (`isErrorForToolResult`, which is the same judgment as Hook selecting `PostToolUseFailure`),
The part status is still `completed`. The tool_result of the live request has `is_error: true`, and the cold recovery will be played back according to the successful result.
Missing this field: After recovery, the cache of the first request will be invalid from this result, and the model will treat failure as success. Settlement now writes
`metadata.providerIsError: true`, cold recovery restores `is_error` according to it. Only affects new results; old parts do not have this field,
The cold recovery behavior remains unchanged and is not inferred from the output text. The tool_result text, `ToolCallResult` event, and App tool card remain unchanged.
See [Session Persistence](../session-persistence.md) "Completed tool metadata" for details.

## Tool JSON Schema generation (2026-11-14)

The tool contract `@pixcode/contracts` uses the same zod 4 as core (same version as `packages/shared`). `toToolJsonSchema(schema)`
(contracts `tools/json-schema.ts`) Call zod's `toJSONSchema`: target version draft 2020-12, `io` uses the default `output`,
`unrepresentable` uses the default `throw` (types that cannot be expressed by JSON Schema, such as bigint, date, map, set, transform, `undefined`,
An error is reported directly when generating; the schema with transform is only used for runtime analysis, and the provider schema is generated from the field schema without transform),
The result retains `$schema`. Organize node by node when generating:

1. Change union’s `oneOf` to `anyOf`.
2. The branches of anyOf / allOf are not merged: the nullable field outputs `anyOf: [{…}, {"type": "null"}]`, but does not output `type: [..., "null"]`.
3. Metadata keys such as `description` are listed first, and the remaining keys maintain the output order of zod.

The `required` of object directly uses the result of zod: the outermost layer is `.optional()` and the field output can be omitted without entering `required`; the outermost layer is
The fields of `.default()` must have a value in the output and are required. `properties`, `required`, `additionalProperties` are also output in the order of zod.

The root node of the tool input schema is `type: "object"` without anyOf / oneOf / allOf: Anthropic API rejects combining keywords on the root node
(400 `input_schema does not support oneOf, allOf, or anyOf at the top level`), anyOf in the field is acceptable. Combination constraints
Put it into the refine of the runtime schema and tell the model through the field description. core `tool-contracts.test.ts` checks the root node and checks anyOf
Keys that the provider does not recognize, such as `$ref`, do not appear in the branch.

The generated results are byte-for-byte identical to the target version's output for the same zod schema. Fields with default values ​​but that can be omitted from the model are written as
`.default(x).optional()` (Edit `replace_all`, ListWorkflowRuns `limit`, the clamped preprocess of `limit` is placed in default):
The field does not enter `required`, and runtime assumes default value when omitted; `?? defaultValue` in the handler only narrows types and does not take effect at runtime. Only default values,
Fields without `.optional()` (ToolSearch `max_results`,
TaskOutput `block` / `timeout`, AskUserQuestion `multiSelect`) are marked as required by the generated results, and `required` is no longer manually rewritten.

Changes to the tools section (only affects new requests, the cache of the first request will be invalidated once after the upgrade):

- nullable and union fields changed from `oneOf` to `anyOf`: CronCreate `delayMinutes`, CronUpdate `maxRuns`, AmendWorkflow
  `max_concurrency` / `subagent_model`.
- `.int()` fields have a safe integer upper bound `maximum: 9007199254740991`: CronCreate `maxRuns`, CreateWorkflow `max_concurrency`,
  As well as CronUpdate `maxRuns` and AmendWorkflow `max_concurrency` in the anyOf branch.
- The input schema of DeferredToolCall is changed to the same entry (originally the unorganized draft-07 output).
- submit_result's `result` is marked as required (zod 4's `unknown()` is not an omitted key), consistent with the typed declaration; omit `result`
  Parameter errors are returned before execution.
- Input schema bytes for other tools are unchanged. The output schema is not sent to the provider and changes with zod 4 (anyOf, int upper bound, fields with default values
  Required, such as `multiSelect` output by AskUserQuestion), which only affects local output verification.

Reason for repair: The tool contract originally used zod 3, which was generated by zod-to-json-schema and then sorted out the key order to imitate the output of zod 4; union was changed to
`oneOf`, the required rules for the default value field are also different, and `required` can only be manually rewritten tool by tool. After migrating to zod 4, use the generated results of zod directly.
Only keep the above 3 items.

When running an error, use the default English text that comes with zod 4 (for example, `Invalid input: expected string, received undefined`), without customization.
error map; first input verification directly uses runtime issues, and no longer projects zod 3 issue into zod 4 structure (root directory
`docs/model-tool-call-validation.md`).

## Tool error packaging and text (2026-11-14)

The boundaries remain the same: unknown tools, unparsable JSON, schema failures, `validateInput` rejections, and expected failures returned by handlers
(`{ result: false, errorCode, message }`) is packaged by executor into `<tool_use_error>…</tool_use_error>`; permission denied, hook denied,
I/O exceptions thrown by the handler are not wrapped. The App still displays `error.message` (without label), so when only the packaging is changed, the UI remains unchanged, and when the text is changed, the UI changes accordingly.
Only the newly generated results are affected, the sent history is not rewritten, and cold recovery reads the persistent `modelContent`.

Only the packaging is changed (the text remains unchanged, the original exception was thrown):

- Write: The existing file has not been read `File has not been read yet. Read it first before writing to it.`（`errorCode` 2); it was changed after reading
  `File has been modified since read, either by the user or by a linter. Read it again before attempting to write it.` (3).
  The same two cases of Edit used to be wrappers, and Write is now the same as it. The check time remains unchanged, still in the handler and after permissions.
  The MEMORY.md that is truncated and injected into the context (the model only sees the beginning) also uses the sentence "have not read" without writing "use Edit" instead: Edit also requires that it be read in full first.
  Doing that will lead to another failure.
- TaskStop: `Task <id> is not running (status: <status>)` (3); `Missing required parameter: task_id` (1).
- DeferredToolCall admission failure 4 sentences (1), see 19-tool-search.md.

Wrap and change text:

- Skill not found (no hit after rereading the directory, so it is determined in the handler): `Unknown skill: <name>`; there is a name or qualified name in the directory with its
  When the edit distance does not exceed 2, take the nearest one (if the distance is the same, take the front one in the directory): `Unknown skill: <name>. Did you mean <other>?` (2).
  `skill` is empty after removing the whitespace: `Invalid skill format: <skill>` (1, `validateInput`). adapter throws `SkillNotFoundError`,
  The CLI command `Skill not found: <name>` is unchanged. The subagent is the same as the main session: the name is not in a directory it can see (with `skills` whitelist filtering)
  It also reports `Unknown skill`, `Did you mean` only selects from the directory it can see, and does not prompt it for skills that cannot be used.
- TaskStop No task found with ID: <id>. This lookup failure does not mean the task has completed or stopped;
  use the full task_id returned when the task started to stop it.`(1). Running tasks are not listed.
- Write (02-write.md): Each has special text when the target is a directory and not an ordinary file (17 / 18).
- Edit encountered a file that cannot be read in UTF-8 or GB encoding: private text (15,03-edit.md).
- Read binary extension and device file: only the text is changed, the extension table remains unchanged (01-read.md).
- Unparsed tool JSON: `InputValidationError: <tool> was called with input that could not be parsed as JSON.…`
  (Root directory `docs/model-tool-call-validation.md` "Malformed tool input JSON").

Only change text (errors without packaging, successful output, or errors that were originally packaged):

- PreToolUse hook deny no reason: `Hook PreToolUse:<Tool> denied this tool`; hook blocks with exit code 2:
  `PreToolUse:<Tool> hook error: [command hidden]: <stderr>`, do not write Hook command, the command may have credentials (root directory
  `docs/hooks-runtime-contract.md`).
- hook The rewritten input does not comply with schema:`PreToolUse hook for <tool> returned updatedInput that failed schema validation: <Question by question>`
  Add a line `The tool input from the model was valid; the hook's rewrite of it was not.`.
- Fill in other issue lines for each issue of InputValidationError, and write the path for nested redundant parameters (`docs/model-tool-call-validation.md`).
- Edit: The escape description of old_string, `.ipynb`, and the file is too large (03-edit.md) were not found. Read PDF `pages` format is wrong (01-read.md).
- SendMessage target does not exist (07-subagent.md).
- No approval client: `PixCode requested permissions to use <Tool>, but you haven't granted it yet.`; Write / Edit
  `PixCode requested permissions to write to <file_path>, but you haven't granted it yet.`. Guarded mode still throws
  `No permission client configured for <Tool>`.
- `disallowedTools` Denies entire tools: `Permission to use <Tool> has been denied.`. Denials from project permission rules may only be for some inputs,
  The text remains unchanged.

The text remains unchanged when the user refuses with feedback: keep `STOP what you are doing and wait for the user to tell you how to proceed.`,
Pick up again ` To tell you how to proceed, the user said:\n<feedback>`. This sentence is intentionally retained: the model must first stop the current operation and then continue according to the user's instructions.

The tool schema, description, tools segment bytes, permission rules, events and App protocol remain unchanged.

## Tool error packaging and Read input correction (2026-11-13)

- Unknown tool:`call-runner` of registry miss → `describeUnavailableTool` suffix → `<tool_use_error>Error: No such tool available: <name><suffix></tool_use_error>`.
  The suffix originally only covered MCP; now it includes Grep/Glob for Bash, built-in tools are not registered in this context (subagent and other two sentences), and capitalization errors.
  For the determination order, see the root directory `docs/model-tool-call-validation.md` "Suffix of Unknown Tool".
- Unfound deferred tool parameter validation failed: error correction section moved from after `</tool_use_error>` into wrapper (19-tool-search.md).
- Read: The preprocess of runtime schema corrects `offset` / `limit` / `length` before verification, and the numeric string is converted into a number first.
  (01-read.md "Input Correction"), the corrected input enters JSON Schema verification, hooks, permissions and handlers.
- First input verification: when the JSON Schema passes but the runtime schema fails (URL/regex format, `exclusiveMinimum`, blank length removal, refine),
  The executor returns `InputValidationError` before `validateInput`, hook and permission, and no longer throws the original ZodError JSON to the handler;
  When JSON Schema and runtime fail at the same time, the problems reported by runtime will no longer be discarded. The hook's `updatedInput` therefore cannot modify such raw input.
  See the root directory `docs/model-tool-call-validation.md` for the rules.
  Semantic checking that requires friendly text is done by `validateInput` instead, the text remains unchanged: Read's binary and device files (`errorCode` 4 / 9, `error.message`
  No more tags, 01-read.md), SendMessage is blank `message`; WebSearch adds local rejection when two domain names are given at the same time (13-websearch.md).
  The rewritten input of the hook is checked again by the handlers of these three tools.

The tool schema, description, tools segment bytes, permission rules and App protocol remain unchanged. Prematurely rejected input (the runtime validation above failed with `validateInput`
Failure) will no longer issue ToolCallStarted, permission request, PreToolUse and PostToolUseFailure, only ToolCallError; the events of other calls remain unchanged.
Only newly generated results are affected, and the sent history is not rewritten. Cold recovery reads the persistent `modelContent`, which is the same as real-time requests.

## Computer Use of Standalone CLI (2026-11-13)

The schema, description, permissions, events and App protocol of `mcp__node_repl__js` remain unchanged; only the execution environment is changed. The top level that runs directly from the terminal
CLI (non protocol server, darwin or win32) self-signs the credential group when there is no host CUA credentials, and the socket uses the sentinel value `in-process`;
When node_repl-host sees the sentinel value, it runs the broker in this process without connecting to the external Helper. protocol server (desktop, remote)
Behavior remains unchanged. See [cua-standalone-in-process-broker.md](../cua-standalone-in-process-broker.md) for rules.

## Bash image output must be decoded successfully (2026-11-12)

Bash handler `prepareBashImageOutput` → `BashOutput.isImage` → image block of `formatBashModelContent`:
It turns out that after the resize decoding fails, as long as the magic bytes are consistent with the declared type, the original data URI will be sent as an image. Cropped or corrupted images
(For example, stdout is truncated `data:image/png;base64,…`) The header is intact and will be sent to the provider as an image block; provider
After rejection, the bad image is persisted as an attachment, cold recovery is also replayed, and all subsequent requests in the session fail. The declared type must now be consistent with magic bytes,
resize must succeed, otherwise the text is rolled back; WebP does not decode, and checks for truncation based on the total file length declared in the RIFF header (length field + 8). These conditions can be found
Truncation, but WebP and fault-tolerant JPEG and GIF decoders will not detect all content corruption. tool schema,
Descriptions, permissions, events, and App protocols remain unchanged; only newly generated results are affected, and bad images that have been written into history will not be overwritten. Regression coverage decoding failure, type inconsistency,
Fake WebP, truncate WebP fallback text, full WebP remains image, and Jimp adapter rejects truncated PNG, JPEG, GIF. The above fallback depends on
Two adapter behaviors (an error must be thrown if decoding fails, and WebP transmits transparently as is) are written in the interface annotation of `ImageProcessorPort.resizeToFit`.
For rules, see 04-bash.md "Export Contract".

## MCP result deduplication (2026-11-11)

MCP server tools / MCP Apps app-provided tools → Public MCP result projection →
Select content when there is content visible in the model, otherwise fall back to structuredContent → Original result budget →
modelContent persistence and model requests. Select only one representation at a time, applicable to all server and tool names.
Text, images and resources in content continue to be projected, and error flags are processed along the original error path.
CUA producer writes the recovery details required by the model into content at the same time, and the application continues to read structured fields.
The model history uses the already projected content, and the old history is read along with the original format. The original results continue to be available to existing consumers.
The regression covers registration entry, single field compatibility, null value, multi-modal and runtime next round of requests. See [MCP](../mcp.md#tool-contract) for specific rules.

## Read the status snapshot and save only the text hash (2026-11-11)

`Read`, `Write`, `Edit` and `readFileState` snapshot of tool part metadata written after successful inline draft
`contentSha256` (the sha256 of the live record body, calculated according to UTF-16LE encoding, equivalent to the comparison string) replaces the full text of `content`, does not increase `schemaVersion`, and distinguishes the old and new based on whether the field exists.
Cold recovery or same process rewind Records reconstructed from new snapshot have hashes only; before writing stale Check in mtime Compare while moving forward `sha256(Current content)`, the result is the same as the original comparison text.
Old snapshots without `contentSha256` will not be migrated, and text comparison will still be included after cold recovery or rewind reconstruction; the old version of CLI will skip recovery when reading new snapshots. live record still exists
Text, leaving only hashes in memory is the next step. Schema, description, permissions, side effect declarations, model visible results, events, V4 and UI remain unchanged;
`readFileState` is deleted before protocol projection. For the root cause and rules, see [17-read-file-state-resume.md](17-read-file-state-resume.md) "Snapshot does not save text".
Regression: core read state snapshot and runtime cold recovery, rewind reconstruction test, `read-state-hash-resume` case of `e2e/compact-microcompact`.

## Skill name resolution reading session directory (2026-11-10)

The `Skill` handler remains unchanged, and `SkillPort.loadSkill` is still called; the protocol entry, TUI, and headless assembly ports are changed to read the process-level real-time skill directory.
(`createCatalogSkillPort` of `adapters/src/skills/catalog.ts`): Press `name` or `qualifiedName` to check the session snapshot. If it is not hit, flush it again and check again.
The model receives when there is still no hit `<tool_use_error>Unknown skill: X</tool_use_error>`(2026-11-14 (see "Tool Error Packaging and Text" above); only read the `SKILL.md` For the main text, the truncation upper limit remains unchanged. The name is no longer rescanned according to the current working directory
disk, so the skills in the subdirectory `.pixcode/skills` after Bash `cd` can no longer be loaded, and the listing remains consistent with the tool results.
Schema, description, permissions, side effect declarations, events, V4 and UI remain unchanged; the tools section bytes remain unchanged. The workflow child still uses the port when it was created.
The contract can be found in the root directory `docs/skills-live-catalog.md`. Regression: adapters catalog port testing and core skill catalog runtime testing.

## Session list compact activity summary (2026-11-12)

```text
CompactStarted / CompactCompleted / CompactFailed
  -> ProductProjection.control.activeWorks
  -> SessionsIndexProjection.hasCompactWork
  -> sessions-index upsert -> Host shutdown protection activity count
```

`SessionSummary.hasCompactWork` is derived only from `kind === "compact"` in the current `activeWorks`,
Does not change phase, tool execution, or permissions. New CLI always outputs boolean; field optional for compatibility with old frames, false if missing
The cold storage summary is fixed to false. The start and end must participate in summary evaluation and output upsert, other activeWorks
Not set. The list remains conflated, with no new execution state or persistent activity flags added. See the root directory for the complete contract
[Session list specification](../../../../../../docs/v4-refactor/14-sessions-index.md).

## Agent synchronization failure is attached with partial report and agentId (2026-11-09)

child event → `onEvent` requested by `runExploreAgent` → runner collects `ModelComplete` and `model_request_failed` of this run and child session → child turn reports error and task is recorded as failed
→ The error thrown is `AgentFailureHandback` (contracts `tools/agent.ts`, non-enumerable properties, not in `context`) → executor handler failed branch call
`ToolEntry.formatErrorModelContent`, followed by the `modelNote` of `createErrorResult` after the visible original text of the model → `ToolExecutionResult.modelContent`
→ tool part `metadata.modelContent` persistence, cold recovery replay.
It turns out that the parent model only received the original text of the provider (such as 429), but could not get the agentId. The sub-agent that had run dozens of steps could not be continued using SendMessage: the runner only wrote the agentId in
In the `context` of the wrapper, the executor does not give the `context` to the model; when the error of the sub-turn itself is CoreError, it is directly transparently transmitted, not even to the wrapper. Now only gives the text of the model
Append truncation instructions and part of the report after the original text (when there is text in this run; the text fetching rules are the same as "synchronization report"), `agentId` line and `<usage>`. Handover data as non-enumerable properties
Add it directly to the original error, without copying the error or adding a wrapper layer. The error identity remains unchanged from the stack (copying will lose the stack: Node's `stack` is the accessor that reads the internal slot of the original object).
So `error.message` / `code` / `detail` / `stack`, `tool_call_error` event, Agent card
"Execution failure" and hover are unchanged; some reports do not enter `context` and are not included in the log; `message-mapper` strips `modelContent` before sending it to App. tool schema, description,
Permissions, registry / metadata / failed status of `SubagentStopped` are unchanged; only newly generated results are affected. Regression coverage: The model request failed after the subagent wrote the text.
The parent model sees the original text, truncated description, partial report and `agentId` line, and the UI summary only has the original text; when there is no text, only the `agentId` line and `<usage>` are appended; when CoreError is transparently transmitted, the error object is the same as
The stack remains unchanged, and the wrapper branch also has handover; the watchdog timeout is added and the type is still timeout; failure before startup and user stop will not add; the parent model uses the obtained agentId through SendMessage
Continue the sub-agent; the usage is included in the billed failed requests, and the events of other sessions are not counted. For rules, see 07-subagent.md "Synchronization failed".

When the background operation (explicit background, front-to-background, SendMessage continuation) fails, the same collector is used: `finalizeBackgroundFailure` takes the most recent non-empty step of this run and writes the text into it.
The `<result>` of the failure notification is not framed, does not add truncation instructions, and is not written if there is no body; `task-id` is the agentId. It turns out that the failure notification does not contain `<result>`, and the background sub-agent runs for many steps.
Failure, the parent model cannot get the written text. App-side shared parser `parsePixCodeBackgroundTaskNotifications` (`packages/shared`) fails for blocks with `<note>`
Discard `<result>`: only the local agent notification with `<note>`; the merge wheel does not have a structured error, and the failure reasons of the App will be returned to `result` in turn. When not discarded, the hover will display half of the text.
rather than the cause of failure. The workflow failure notification does not have a `<note>`, and its `<result>` is read as usual. Regression coverage: core background failure notification with partial report, without text; BG26 merged
In the notification use case, write the main text first and then 429 the sub-agent. The notification received by the parent model will contain this section `<result>`, and it will not appear on failed hover. For rules, see 07-subagent.md "Background Final State Notification".

## SendMessage does not resume when the last run has not ended (2026-11-10)

SendMessage → `sendMessageToLocalAgent` → terminal task → `resumeTerminalAgentInBackground`: Check the port recorded by child session before recovery
`runExploreAgent` executes the promise and returns a structured failure without changing the registry final state or creating a new runtime. It turns out that it only depends on whether the registry is in the final state: watchdog timeout,
When TaskStop or App stops, the runner submits failed/killed first, and the child runtime is still finishing (it may not settle after abort). At this time, the recovery will be in the same child.
Run two runtimes simultaneously on the session. After the synchronization fails and the agentId is handed over, the sub-agent whose watchdog times out can also be resumed immediately, so the window becomes larger. Tool schema, description and
The success copy remains unchanged; there is only one additional failure copy when the old run is not completed. Regression coverage: Watchdog timeout, SendMessage is rejected when the child is not finished after stopping, and the child is only run once;
After the child ends, the same agentId will be restored normally. For rules, see 07-subagent.md "SendMessage Current Scope".

## SendMessage After cold recovery, press metadata.json to retrieve the subagent (2026-11-10)

SendMessage → `sendMessageToLocalAgent`: When there is no `to` in the registry, press the `outputFile` recorded in the Agent part in the parent transcript to read the `metadata.json` in the same directory (reconciled with the interruption during recovery,
The subagent projection of the new part shares `readSubagentRunMetadata`), and the original `resumeTerminalAgentInBackground` is used after rebuilding the final task snapshot. The registry is only in process memory: App
Restart, process crash, session is idle and is closed by the resident pool and then reopened. The previous sub-agent is not in the registry. It originally returns `No active local_agent task found` directly, and the parent model holds it.
The agentId in transcript cannot be continued either. The metadata of `running` is only recovered as `failed` when the child session is no longer written before this process is started (the same judgment as the interruption reconciliation,
Use `readChildSessionUpdatedAt` to read the session store), otherwise other processes may be running it and it will not be restored. The tool schema, description and copy remain unchanged. Return coverage: previous port
The remaining completed / failed / stopped child agents are continued in the new port, and the successful copy has the corresponding status; after changing the storage directory (the output root directory of the new port is different), it is still found according to the path noted by the transcript, and the restored run is written back to the original directory; there is no transcript, metadata is deleted, it belongs to another parent session (`parentSessionId` in `metadata.json` is inconsistent), child session does not exist, `running`
and returns not found when child was just written; two concurrent SendMessage calls only start one runtime; full runtime close and reopen, resuming the same child thereafter (Agent forked before compact: this failed when index was changed to use active branch only). The index is built during resume from all read messages (`agentId → outputFile`, in memory only); sync and background Agent parts record `outputFile` when the child is ready; new data's `readSubagentRunMetadata` only reads by `outputFile`; deriving directories as `<outputRootDir>/<parentSession>/<agentId>` is reserved for legacy parts lacking structured fields (`readLegacySubagentRunMetadata`), as well as task snapshot continuations lacking `outputFile` (snapshots written by runner all carry it). Recovery outcomes (including non-recovery reasons, with `metadata_mismatch` carrying mismatched field names) and rejections when older runs have not finished are written to info logs, with regression tests verifying `outcome` / `reason` in logs. `running` is judged only by child last write time, which may misjudge if another process executes tools without writing to disk for long durations; no process liveness check is performed, documented as a known limit in 07-subagent.md. Rules follow 07-subagent.md "SendMessage Current Scope".

App line: runner child session ready → launch option `onChildSessionReady` → Agent tool `recordSubagent` → executor hung to
`ToolExecutionResult.subagent` (both successful and failed branches are hung) → Settlement writes `part.metadata.agentId` / `childSessionId` → Cold loading
`subagentInfoFromToolPart`, sub-session directory query reads these two fields. It turns out that the identity is not recorded on the disk, and the reading side can only search regularly from the `agentId:` line of the visible text of the model;
The Agent part that failed to synchronize is in `error` state. This line is only in `state.metadata.modelContent`. When it cannot be read, the identity of the line returns to tool call id and there is no child.
session, the continued `SubagentSpawned` (real agentId, call id of SendMessage, another round) does not match, and there is an extra line. Regression coverage: synchronization completed, synchronization failed,
Agent parts started in the background all have structured identities, and those that failed before the child session is ready do not have them; bootstrap cold loading and sub-session directories get the agentId row identity, sub-session entry and failed status according to the identity on the error status part; desktop SAT32 overrides the Agent that failed to connect after the app restarts. There is only one line, hanging on the original Agent
Card with session entry. One side of these two reads reads the structured field first: the text format has been changed many times, and the old format will read the id in the sub-agent report. If the result is too long and truncated, this line will be lost;
The old part written before the upgrade does not have structured fields: when cold loading cannot read the structured `agentId`, the original `agentId:` regular pattern is used. When the sub-session directory query and crash reconciliation are incomplete, the original logic is used, which is exactly the same as before.

Background startup and output files are also structured fields: `outputFile` is reported when the child is ready (both synchronized and background); launch returns `async_launched` (explicit background, profile background, front to back)
The Agent tool remembers it again and writes `part.metadata.background: true` (it comes from the same launch return value as the launch receipt). Crash reconciliation on recovery (`collectPreviousRuntimeAgentInterruptions`)
Querying with the subsession directory (`candidateFromToolPart` / `loadPreviousRuntimeRunMetadata`) reads these two fields instead. It turns out that the parent agent does not have
When using `Read` / `Bash`, the receipt does not contain the `output_file:` line. You can only find `metadata.json` according to the current configuration. If the user changes the storage configuration, it cannot be found. Subsession directory query and crash reconciliation require `agentId`, `childSessionId`, and `outputFile` on `part.metadata` before clicking the new part to read
(The criterion is core's `hasStructuredSubagentFacts`, shared by both places), otherwise it is an old part, retaining the original logic (receipt prefix, `agentId:` and `output_file:` regular,
When there is no `output_file:`, the directory is estimated based on the current storage configuration: `resolveOutputRootDir` is used for V4 sessions query and TUI observation, `outputRootDir` configured by runtime is used for reconciliation; `sess_subagent_<agentId>` is used when the child session of reconciliation is not recorded), and core is used for reading files. `readLegacySubagentRunMetadata` (after the original read logic was renamed
Keep it as it is; the `readSubagentRunMetadata` with the same name is now only read according to the recorded `outputFile` and is only used for new parts); when the task snapshot does not have `outputFile` when continuing, the directory will still be calculated according to the configuration. Reason for fix (2026-11-11, !3624 review CR-01): Agent line before upgrade when read-only structured fields
After cold loading, there is no sub-session entry, and the sub-session directory does not list them; crash reconciliation skips the old part, and the background Agent left behind by the crash before the upgrade does not receive the "interrupted" reminder, but the interface shows that it has ended according to the old logic (7 of the original 15 reconciliation use cases in staging failed when only structured fields were recognized). The output file of the Agent card on the App side and the background startup judgment of the legacy task flow still read the receipt text and have not been changed. Regression coverage: synchronization and background parts both carry `outputFile`, and background startup and front-to-background parts also carry
`background`, synchronized without; the original cold loading, directory query and crash reconciliation use cases on staging are retained and passed as they are, and the use cases for structured fields are additionally added.

## Agent empty report returns to the latest text (2026-11-09)

child turn → `runAgentToCompletion` → `AgentCompletedOutput.content` → Agent tool result/background task-notification:
The report originally only took `TurnResult.response`, which is the text of the last model step. The report is written in the step with tool call, and the last step only returns empty
When texting, the parent session receives "(Subagent completed but returned no output.)" and can only use SendMessage to wake up the reissue. Now
When the text of the last step is empty, get the most recent non-empty `content` from the `ModelComplete` event of this run in reverse order, and read the same event as the usage summary;
Only recognize the step of the subagent main loop (`querySource: "subagent"`, shared with `querySourceForTask` and `SUBAGENT_QUERY_SOURCE`),
`ModelComplete` written by sidecar requests such as mid-round compression does not count, the compression summary will not be regarded as a report, and the report before compression can still be obtained.
Take only the text, not the reasoning. If all are empty, the original empty report copy will be used. The first run and SendMessage recovery use the same entrance; the front-end tool results,
The background notification `<result>` (used by the App to update the background Agent tool card content) and the output file read the same report. Cancellation and error reporting are still handled by `executeTurn`
Throw an error without going back. The tool schema, description, permissions, events, and App protocols remain unchanged; only newly generated results are affected. When the regression coverage subagent first writes the report and then calls the tool, and the last step is empty text
The parent session gets the report, and when the last step after automatic compression in a round is empty, it gets the pre-compression report instead of the summary. For rules, see 07-subagent.md "Synchronization Report".

## SendMessage declared as read-only (2026-11-09)

`sendMessageToolEntry.metadata.readOnly` → `PermissionService.resolveCapability` → Plan gate: `SendMessage` changed to
`readOnly: true`, consistent with `Agent`, is released by `mode.plan.readOnly` under Plan. Originally rejected by `mode.plan.nonReadOnly`, parent session
The completed subagent reissue report cannot be awakened under Plan, and the path of "recovered subsession enters Plan" in 07-subagent.md cannot be reached from the model side.
When resuming the ended subagent, the subsession mode is recalculated according to the current state of the parent session; sending a message to a running subagent only delivers the message, and the subagent still maintains the same mode as when it was started.
The pattern is executed and the Plan does not constrain it (accepted behavior change). Determination of other modes
The result remains unchanged (originally released via `mode.build.sessionState`, now via `mode.build.readOnly`); scheduling is still performed by `concurrentSafe`
Decision; streaming ahead execution requires `sideEffectScope: "none"`, SendMessage is `"session"` and is not affected. `readOnly` does not enter
Provider request, tools section bytes remain unchanged; tool name, schema, description, `permission` statement and App protocol remain unchanged. `ToolCallStarted`
SendMessage in payload (`resolveToolCallCapabilityFlags` from executor) and tool usage telemetry (turn-tool-usage / usage-observability)
`readOnly` then becomes `true`, `sideEffectScope` is still `"session"`; bootstrap session-mapper strips these two before sending it to App
Fields, events received by App remain unchanged; dynamic workflow is determined by scope and will not be affected. Regression override Plan parent session
Call SendMessage via the model to resume the ended subagent: Call Release, and the subsession rejects the write command under Plan. See the root directory for rules
`docs/plan-mode-approval-boundary.md`.

## Block order of tool part (2026-11-03)

ToolPart adds an optional `blockIndex`, which shares the block arrival sequence number in the model response with the text/reasoning part. pending,
Running, completed / error Each write must bring the calling object's `blockIndex`: conflict update and overall replacement of `savePart`
`data`, if the entire message is missed to be written once, it will be processed as the old message, and the sorting will return to the layout before the change, and no error will be reported or logged. Add tool part
Check this when writing points.`declarationIndex` No more writing, only reading from the old data.session-store Ordered messages when reading
Press `blockIndex` to rearrange block parts; cold recovery press `blockIndex` to restore the order of tool calls and results; live in
`executeToolCallsForModelStep` schedules, executes and submits the results in the same `blockIndex` order; browser screenshot tool part
Does not enter model history. Tool schema, permissions, events, and V4 protocol fields are unchanged. See details
[Assistant content block order](../model/assistant-block-order.md).

## CMD automatic authorization tightening (2026-11-09, 2026-11-13 restores read-only judgment based on CMD syntax)

session fixed `bashShellSelection` → Bash runtime capability / command permission policy →
Existing Approval → ExecutionPort. Bash AST cannot be used to grant read-only approval when `cmd` or `legacy-shell` is explicitly selected.
Nor is it automatically allowed via its prefix/wildcard derivation; authorization recommends only keeping the full command. The root cause is that Bash will replace the `#`
CMD commands are treated as comments so that approvals see fewer actions than are actually performed. Ability events also pass the same shell selection.
The existing mode semantics of full command authorization, tool-level explicit authorization, and yolo/guarded remain unchanged. Existing rule matching of deny/ask is retained,
It cannot be claimed that full CMD subcommand deny matching is supported. POSIX/Git Bash and old internal calls that don't pass selection continue to behave the same.
No changes to tool schema, command execution, permission event fields, or desktop/mobile projection.

2026-11-13: The above tightening has caused CMD/Windows to fall back to shell users. Even `dir` and `git status` are rejected under Plan (Explore sub-agent inherits
Plan, exploration is basically unavailable), and each item under Build must be approved. Now restore read-only according to the actual execution syntax: `bash-cmd-readonly-policy.ts` only in the actual executor
When it is cmd.exe in the system directory (`cmd` or `legacy-shell` in Windows, the shell path after realpath is equal to `%SystemRoot%\System32\cmd.exe`
Or cmd.exe under SysWOW64, the naked name `cmd.exe` is not recognized) judged according to CMD syntax,
Only accepts a single simple command composed of whitelisted characters. The command is limited to `dir`, `type`, `findstr`, `where` and git read-only subcommands; external programs require the working directory and
No directory in the PATH located in the workspace has a program with the same name, and all PATH entries are full paths with drive letters; UNC / `\??\` paths and device names are rejected. Plan release determined to be read-only, Build/Edit exemption from approval, and capability event reporting
`readOnly`; the rest are still Build/Edit request approval and Plan rejection. `legacy-shell` (`/bin/sh`) on POSIX is still not read-only.
Regression covers commands in the form of screenshots, command connections/pipes/redirects/variables/escapes, programs with the same name, UNC, device names, prefix/wildcard authorization not allowed, complete authorization,
Plan rejection, execution end zero call before approval rejection, and capability events. See [Bash](04-bash.md#bash-tool) for rules and whitelists.

2026-11-16 (ZP-20261103-14): The tool strategy of Memory Agent (Extraction, Dream) originally directly adjusted the Bash AST read-only judgment.
Regardless of the shell selection; its executor is executed with yolo, and you can also use `type # & ...` to execute any command in the background under a CMD session.
Now when cmd.exe is executed (`cmd`, or `legacy-shell` on Windows), the policy will use the above CMD read-only determination, Memory's `rm` `.md`
The whitelist is also not allowed; other shells maintain the original Bash AST determination, including `legacy-shell` that falls back to `/bin/sh` on POSIX (`#` is also a comment,
The bypass is not established and will not be tightened due to this repair). Policy and executor read the same shell selection snapshot, see [Memory](../memory/README.md).

## Bash injects session context environment variables (2026-11-01)

Bash handler → `createExecutionRequest` → `ExecutionRequest.env.set`: every Bash call (foreground, explicit background,
Timeout to background) are set `CLAUDE_CODE_SESSION_ID` / `CLAUDE_SESSION_ID` / `PIXCODE_SESSION_ID` (current session ID) and
`CLAUDE_PROJECT_DIR` / `PIXCODE_PROJECT_DIR` (session workspace root directory `workspaceRoot`), the remaining variables are still by adapter default
inherit. Reason: The `!` block of the custom command was changed to transfer the model to be executed by Bash ([custom-commands.md](../custom-commands.md)
"Dynamic expansion"), originally this set of variables was only provided by the shell executor in the command parsing phase; plug-in scripts (for example, in its own process
Reading the session ID (stop hook status file to distinguish the session) requires getting the same value in Bash. Variable names and values ​​​​and hooks
`createPluginEnvOverlay` consistent. The tool list, schema, description, permission determination and App agreement remain unchanged. Regression override Bash request with
This set of variables, as well as the commands transferred for execution in desktop E2E, read the current session ID and workspace path.

## Built-in Explore inherits parent session permissions (2026-10-31)

Agent tool → runner → `resolveSubagentPermissionMode`: The built-in Explore is no longer fixed to yolo, like other profiles
Inherit the parent session mode and Plan status; the child session uses the parent session's `PermissionService` (allowedTools, disallowedTools,
Intra-session authorization will take effect), and no new instances of the default configuration will be created. Explore's Bash is determined to be read-only by shell AST: read-only commands are allowed,
Non-read-only commands request approval under the parent session build/edit and are delegated back to the parent session, rejected under Plan, allowed under yolo, and guarded
When dangerous command rules are hit, confirm once and let the rest pass; WebFetch
It is also determined according to the parent session mode. Reason for repair: Explore only relies on prompt to constrain read-only. After prompt injection, the model can be accessed through `Agent(Explore)`
Execute arbitrary Bash without approval under the build or Plan parent session. The tool list, schema, description and App protocol remain unchanged. Regression overwrites parent session
Bash/WebFetch judgment and execution of Explore under build, build + Plan, yolo, and E2E of the parent session approval card.

When `SendMessage` resumes the ended child session, it also recalculates the child session mode according to the current mode and Plan status of the parent session: the child runtime is calculated based on the newly calculated
`{ mode, planEnabled }` calls `resumeFromStore` (`executionStateOverride`) to overwrite the execution state of the disk. The recovery path used to be
In download mode, after the parent session is changed from yolo to build, the restored child sessions (including Explore that was downloaded to yolo before the upgrade) can still execute commands without approval.
Regression coverage of yolo→build, build→Plan and Explore restoration.

## Plan mode is only tightened on the original mode (2026-10-31)

tool executor → `checkStaticToolPermission` → `PermissionService.checkPermission`: disallowedTools,
After the item deny/ask, `planEnabled` first passes through the Plan gate, and then goes to the original mode judgment. Gate only releases directly, read-only, approval-free tool
Session control tools with declaration `allowedInPlanMode`; read-only tools (WebFetch, `readOnlyHint` MCP) that require approval are handed over to
Original mode; non-read-only, non-destructive MCPs are handed over to the original mode in yolo/guarded mode, and the rest are returned in the original mode.
`mode.plan.mcp` asks with `optionsPolicy: "no-always-allow"`, before allow rules; other non-read-only tools
MCP with destructive is still rejected with `mode.plan.nonReadOnly`. When the gate does not reject the guarded dangerous command, it will be confirmed once.
(`userApprovalRule`) takes effect before the original mode is determined and will not be skipped by Plan. executor merges the `optionsPolicy` in the decision into
Approval request, v3/v4 projection accordingly removes "Always Allow" and "Full Access". The original implementation replaces the original mode under Plan and does not look at it.
`needsApproval`, WebFetch and MCP (`js` with host `node_repl`) are wider under Plan than build.
The tool schema, description, registration, and App protocol fields remain unchanged. Regression coverage Plan × original mode judgment matrix, allow rules cannot be skipped
MCP queries, approval requests without always allowing, and `EnterPlanMode` followed by calling MCP to request approval first.
See [Plan Mode Approval Boundary](../../../../../../docs/plan-mode-approval-boundary.md) for rules.

## The plug-in Agent permission mode can only be tightened (2026-10-31)

Plugin agent file (default `agents/` and the directory declared by manifest `agents`) → `loadPluginAgentTemplates` retain frontmatter `permissionMode` and mark
`permissionModeRestrictOnly` → Namespace and naked name aliases (same profile expansion) → Agent tool runner
→ `resolveSubagentPermissionMode` first maps the sub-session mode according to the declaration, and then `restrictPermissionMode`
Compare with the parent session mode and take the stricter one. The strictness from strict to lenient is plan, build, edit, guarded, yolo;
`bypassPermissions` and `dontAsk` correspond to yolo, so the plug-in declaration cannot be relaxed; `auto` is not implemented and is handled as inheritance.
Official and third-party plug-ins have the same rules. User-level profiles take effect as declared, and project-level profiles are still stripped during parsing.
The mark only exists in the `AgentProfile` within the CLI process and does not enter the `agentProfileSchema` of Host→CLI.
The tool schema, description, app protocol, and UI projection remain unchanged. Regression coverage strictness matrix, official/third-party plug-in
There are five declaration values ​​and two call names of `bypassPermissions`, `dontAsk`, `acceptEdits`, `plan`, `auto`, and when the parent session is built, the plugin `bypassPermissions` and the Bash of the child session still request approval.
For rules, see [Project Configuration Trust Boundary](../../../../../../docs/security/deep-link-project-trust-boundary.md).

## Official command environment packaging retains Bash background capabilities (2026-10-28)

Bash handler → `withOfficialCommandEnv` injects session environment → original executor
`runBashWithBackgroundLifecycle` → Original background task registration, output and completion notification.
The packaging layer reuses the capability interfaces and detection functions exposed by the core, and only exposes the corresponding methods when supported by the underlying layer; explicit background and timeout transfer to the background
The original mode, cancellation signal, event callback, result and error are all retained. The background state is still uniquely managed by the original executor.
There are two capabilities outside the `ExecutionPort` interface, `runBashWithBackgroundLifecycle` and
`waitForBackgroundTask`, both must be transmitted transparently: when the latter is missing, background tracking returns to 1 second polling.
Bash completion notification will occur later than the next model request in the same tool-loop.
`env.base: "empty"` is not injected, and the existing execution strategy is used when the endpoint is unavailable.
The return covers the real life cycle entrance and background waiting entrance after packaging. Desktop E2E rerun: background 26/26 passed,
background-bash-output 7/7 passed, bash-direct-output 6/8 passed - front and backend of `BDO05` 5 GiB
The boundary is not executed due to the precondition that the available disk is less than 12 GiB. The background variant will pass through this link and still needs to be run on a machine with sufficient space.
Log evidence is that Bash's `background_task.tracking.started` reverts to `hasDirectWaiter: true`.
No changes to tool schema, permissions, model result formats, or app protocols.

## Bash sed read-only permission closed (2026-10-28)

The `sed` script can execute external commands or write files. The shell AST and parameter whitelist cannot alone prove that it is read-only. share readonly
The policy only allows two complete script subsets: numeric line number printing and standard input replacement; reuses AST argv and does not re-parse shell text.
`readOnly`, `concurrentSafe` and approval-free capabilities are only granted after parameters, complete scripts and file parameters pass the whitelist at the same time.
The link is still Bash AST → readonly policy → runtime capability → PermissionService → executor:
Plan (old `mode=plan` and independent `planEnabled=true`) reject non-read-only Bash by existing rules; normal Build
Approval is requested by default. Other modes and explicit authorization after Plan is closed continue to follow the original permission rules. Pipes, command chains and supported
sed in the wrapper must also pass the same whitelist, and the project allow cannot lift Plan's restrictions on non-read-only Bash.
`-e`/`-f`/`-i`, unknown parameters, execution/writing scripts and option parameters after scripts are not automatically released; the in-place modification recognition of the display layer is retained.
Do not change Bash schema, execution command, permission event structure or desktop/mobile phone projection; PermissionDenied will be used when Plan is rejected.
PermissionRequested is not sent and ExecutionPort is not called. File viewing continues to use Read first.
Regression covers safe printing/replacement, script execution/writing, parameter and escape boundaries, independent Plan, explicit allow, Build approval and cat/grep release,
And verify rejection events and execution-side zero calls via the real executor. Runtime acceptance checks files in the temporary directory as a side effect.
See [Bash](04-bash.md) and [AST Permission Semantics](../../../bash-tool-ast-permission-semantics.md) for complete boundaries.

## WebSearch Budget for Dynamic Workflow Subagent (2026-11-02)

The dwf subagent has an upper limit on the number of `WebSearch` calls for each ask: the default is 128, and the `budget.webSearch` of persona can be set to 0–1024
(Compilation time 9013 check). Link: facade `AgentPersona.budget` → engine `normalizePersona` retains legal values,
`personaIdentity` is not included in the cached identity → driver reads the upper limit when establishing a session, `startAsk` resets the count to zero → runtime factory injection
`WorkflowWebSearchBudgetPort` → runtime deps → executor → tool context → WebSearch handler `charge()` before sending the request.
When the quota is exceeded, the handler returns `ToolHandlerFailure` and does not send internal requests. The tool schema, description, permissions, tools segment bytes, protocol and UI remain unchanged;
Sessions without ports behave unchanged. For specifications, see `13-websearch.md`, root directory `docs/dynamic-workflow/authoring.md`
"A subagent's search budget" and `packages/dynamic-workflow/docs/execution-engine.md` "Search budget".

## Workflow run held by other processes (2026-11-01)

`FillWorkflowHole` and `AmendWorkflow` read the newly added `liveInThisProcess` in `resolveInput` snapshot: when run is not finalized and the engine is not in this process,
If the confirmation window is not opened, `hole_not_waiting` and `workflow_run_held_elsewhere` (log code 30) will be returned respectively. This window is open until the user approves it before it fails.
The tool schema, description and tools section bytes remain unchanged; only the results before the permissions are changed. Completed runs can still be modified from other sessions via the confirmation window.
For specifications, see `docs/dynamic-workflow/launch.md` "Approval" "Amending this session's runs".

## When sending immediately, the front-end Agent switches to the background (2026-10-29)

send immediately (`stopActiveForegroundExecution` with `preserveQueueAutoDrainOnCancel: true`) → abort reason
`InputPreemptionAbortReason` (contracts errors, `kind: "input_preemption"`) → turn abort scope → executor
`executeWithTimeout` → Agent handler's `abortSignal` → subagent runner's task abort.
The executor creates a takeover point (core `InputPreemptionSlot`) for each tool call. Tool context `ToolExecutionContext.inputPreemption`
Only exposes its `register` (contracts tools/contract `InputPreemptionControl`), and the takeover point with `decide` is handed over directly by the executor
`executeWithTimeout`: The judgment function has side effects (it will be transferred to the background if it can be transferred to the background), and the handler cannot call it (2026-10-30).
Agent handler passes it to runner via `SubagentRunOptions.inputPreemption`,
runner registers the judgment function. When this reason arrives, the executor (there is still a runner waiting in the foreground) calls this judgment function in the same abort: when `wait`, the executor does not judge cancellation,
Wait for handler to return; cancel immediately if `cancel` or not registered. Only when the foreground is waiting (the runner is waiting for the child to complete or transfer the request to the background) can it claim:
`registry.requestBackground` will go to the background successfully, and the runner will return `async_launched` within several microtasks (the executor will return `trackBackgroundTask` as usual,
Send `<task-notification>` after completion); cancel during startup phase, final phase (child has completed, failed or idle timeout), deny or task has ended, the same as before.
No matter which exit the wait ends from, close the claim first and then read the registry; the front desk waits for the transfer to the background and the child to complete or fail one after another, and the registry will take the background branch; when the runner has closed, the tracker will no longer write
`BackgroundTaskStarted` (2026-10-30, see turn-steering). The result of Agent after claiming is always small `async_launched`,
No artifact is written; the PostToolUse hook uses the signal passed in by turn (aborted, the hook is recorded as canceled, and the tool result remains unchanged), and the wait hook is sent immediately.
The tools schema, description, permission declaration, tools section bytes, event types and V4 projection are unchanged: the Agent line shows the same startup results as `run_in_background`,
The task appears in the background panel. Stop, edit retry, stop when idle, cancel the foreground agent even when disconnected. See the rules
[turn-steering front desk subagent to backend](../loop/turn-steering.md#front-desk-sub-agent-transferred-to-back-office-2026-10-29).

## The final event of stopping the foreground Agent startup phase (2026-10-29)

When the foreground Agent is stopped, times out, or fails to start before the child is ready, the child agent events and Agent results of the parent session are only determined by the registry.
Use the same judgment as the main catch after ready:

- `onSessionReady` initiates `SubagentSpawned` to read the registry synchronously before writing. The task executed this time has been removed, changed execution, or has reached the final state
  (`stopTask` has been closed as killed), do not write Spawned, reject it, and let child finish.
- The catch in the startup phase reads the registry. This execution has been killed: keep this record, written by `stopTask` as `SubagentStopped(stopped)`,
  The Agent result is `ToolCancelled` (`Subagent was stopped by user`, the same as the main catch), regardless of which error comes first.
  Other situations: remove the record (do not touch it when the record already belongs to another execution); when Spawned has started writing, wait until it is finished and add another `SubagentStopped` (`failed`, error text and foreground failure
  Same as `selectExecutionErrorMessage`); it will not be added before writing is started.
- Reading the registry and initiating writing, `stopTask` changing the registry, catch reading and removing the registry are each in a synchronization code, and the event store is in
  The sequence number is assigned when writing is initiated, so no timing is required, and Spawned will not appear after the final state.

Reason for repair: On 2026-10-29, the persistence of the child was still completed and Spawned was written, but there was no final state. The projection left a child agent that was always running.
On 2026-10-30, when `stopTask` was closed first, catch was written as failed, and the same subagent had two final states. 2026-11-12, `stopTask` needs to wait
`SubagentStopped(stopped)` cancels the foreground child after writing. During this period, the child is ready and still writes the Spawned after the final state; catch reads
The record is still removed after being killed. When the owner closes, `stopTask` will not write the final state after writing the product and cannot read the record; `onSessionReady` refuses to be used normally.
Error becomes the Agent result as is, and single-stop subagents appear as failed. Agent tool schema, tools segment bytes and V4 projection rules remain unchanged;
The stop and background path after being ready does not pass through here. See [07-subagent.md](07-subagent.md) for rules and known limitations. Step 11 of the execution process.

## Session ID compatible (2026-10-28)

Ordinary new recovery `sess_${crypto.randomUUID()}` (UUID v4); the identity of the persisted `session_` remains unchanged.
Composer session mention → runtime reference reminder → `ReadSession` (`sessionId` writing method)
→ Session database query of the original ID → Tool results of the original ID, compatible with both prefixes. As of 2026-11-03, the reminder no longer points to the deleted ReadSessionContext.
The mailbox directory is still isolated according to the original ID; path security verification, permissions, tool timeout and return structure are retained.
Regression covers two historical suffixes, mixed reference deduplication, illegal ID rejection, accurate reading, and continued conversation after a full restart.
See Session identity compatibility in the root directory `docs/session-context-tool.md` for complete specifications.

## Delete ReadSessionContext and add ReadTopicResource (2026-11-03)

The design can be found in the root directory [Conversational Tool Design](../../../../../../docs/architecture/pixcode-app-control-design.md) 0.8.

- Delete: `contracts/tools/read-session-context.ts`, core handler, `session-context` only serve the tool's extraction and topic original text modules, `read_session_context_*` model call telemetry, corresponding CLI testing and E2E (O07, tool cross matrix item). `#sess_*` prompts to point to `sessionId` of `ReadSession` instead.
- Added `ReadTopicResource`: managed module `topic-resource-tool` (`core/src/tool/topic-resource/`, including schema, resource reading implementation and CONTRACT.md; handler in `tool/handlers/read-topic-resource.ts`). `contract.ts` defines the input `{ inputId?, messageId, index? }` and the output `{ status, path, fileName, mime, bytes, messageId, index }`; core handler reuses the original topic resource authorization and hosting placement; it is only registered when `topicResourcePort` is injected at runtime (App hosting session), and does not belong to the dynamic workflow grayscale gate, `shouldDefer: true`; `readOnly: false`, `sideEffectScope: "session"`, no approval required; permission name `session.topic_resource.read`; workflow actor disabled.
- Link: Model call → schema verification → permissions → handler (session library reads trusted input intent → resource index verification → Host port reads according to authorization → artifact store managed binary) → tool result only contains path and metadata → UI adopts universal tool card. ReadSessionContext calls in the old session are still displayed by the app's original read-only renderer.
- Verification: core handler test (authorization, index, port missing, size and encoding verification), registration condition test, bots E2E BOT-E2E-TP-05 changed to new tools.

## Shared CLI tool request attribution (2026-10-27)

Timed and idle tools inherit model input, permissions, results, and persistence contracts. protocol port from self session record
Get workspace, negotiated `sessionWorkspaceRouting` capabilities attached to Host request; list, delete,
Updates and self-suspension must also carry ownership and cannot use the directory to which the physical connection was first bound. When your own workspace is missing
Explicit failure; keep the original parameters when the old Host has not negotiated capabilities. Host uses the registered session/workspace to verify the route.
Unknown ownership in shared connections is not accepted. Tool execution remains unchanged with desktop continuous and mobile phone replayable projection owner.
The return includes old and new protocols for both types of ports, independent approval of the shared CLI, and real Bash cwd writing; see the complete design
[Shared CLI](../../../../../../docs/shared-task-cli.md).

## Read read status and compaction file recovery (2026-10-22)

Read will no longer record read status snapshots when returning `file_unchanged`; hydrator skips such results (including snapshots stored in old data),
Restore the view from the previous real read. compaction file recovery instead rereads the entire current file after summary: select only Read / Write /
Edit records, without going through the tool calling process (no hooks, no tool events, no pop-up windows), only skipping the read permission deny rule: new executor
`areReadsDeniedWithoutPrompt`, which shares the same mode and rule determination (`checkStaticToolPermission`) as the tool call, only loads a batch of files
One time rule. The rules are matched according to the original string, so the read status is recorded in the original writing method of the tool input (`requestedPath`, Read/Write/
Edit is recorded when writing the read status; cold recovery is taken from the input of the tool part and is not written into the snapshot). When restoring, it and the normalized path are judged once each, and if any one hits deny, it is skipped. The replenishment results are written to the live reading status table without being written to the disk. Read's schema, permission statement, model visible result text and UI/V4 projection remain unchanged; attachments will be added after compaction
The content becomes the current content of the file, which only affects the newly generated compaction, and the persisted ones will not be overwritten. See the rules
[rewind-compact.md](../rewind-compact.md) and [17-read-file-state-resume.md](17-read-file-state-resume.md).

## Agent historical name recovery (2026-10-27)

`subagent_type` of persistence Agent/Task tool input → agentType of transcript hydration →
SubagentSpawned/Completed → V4 subagent row → App summary name. Explicit agentType for output and metadata
Continue priority; input reads subagent_type and is compatible with agent / agentType. If missing, the original subagent is retained and falls back.
Does not modify persistent data, tool schema, permissions, or execution behavior. Regression override plain text output with output name precedence.

## MCP Manual Trust (2026-10-23)

Workspace direct MCP declaration → bootstrap current declaration snapshot → user domain item-by-item trust → MCP port admission →
connectionpool/stdio/HTTP/SSE → Tools & Resources. If not trusted, no connection will be made, no credentials will be issued, and callable tools will not be registered;
Claims and trusts are reread for each connection admission; calls within the connection only check gate memory. Automatic reconnection within a session will retain the original authorization, and revocation or configuration changes will take effect when the connection is admitted to a new/restarted session.
Desktop and mobile settings send precise summaries through the same target Host, and the authorization tool can be called without adding new models.
For the complete contract, see "Manual Trust" in the root directory `docs/runtime-tools/mcp-status-list-control-plane.md`.
Explicit default/connect workspace switching first invalidates the old setting gate; read-only status does not switch gates and does not clean up other workspace connections. Commands, environment variables, and quarantine fields are consistent between review and execution.
Bad statements are rejected one by one, and the empty `.pixcode` map follows the `.agents` fallback; subscription release does not require execution authorization, and the user source is retained by the assembly layer.
Workspace MCP access follows the intra-session non-blocking prompt of Hooks: gate rereads the current statement → session event → V4 snapshot → composer icon pop-up layer;
After setting authorization, only the projections to be reviewed in the same workspace will be refreshed and will not be automatically connected. Showing and ignoring does not change the tool's execution authorization.
Prompt reading only occurs during initialization, new user input consumption, recovery and explicit authorization changes; ordinary model continuation and internal continuation do not read prompt configuration.
The new user input contains user guide/steer; the first input is reused for initialization reading. Configuration loader retention; prompt refresh does not change admission results for existing connections.
Admission prompt updates do not count as session activity; neither cold restores nor authorization notifications may override sessions-index activity time.

## node_repl description only leaves cross-skill contracts (2026-11-09)

The tool description of `mcp__node_repl__js` deletes the exclusive usage of Computer Use and Browser Use, and only retains routing and capabilities, `title`,
`timeout_ms`, `nodeRepl.write` / `nodeRepl.emitImage` with "bootstrap on every call", length 2182 → 955 characters;
The last sentence of server instructions is shortened to "Every `js` call starts fresh." (622 → 530). CUA segment is v1 SDK legacy: Requirements
`nodeRepl.write(state.text)` and `state.state_id` are contrary to the current skill's "watch for self-display, do not write again" (SDK side view
emitText comment of `computer-use-client.mjs`); the remaining tab recovery, coordinates, cell bootstrap and other sentence skills have been covered.
`nodeRepl.cwd/homeDir/tmpDir/requestMeta/setResponseMeta` is no longer listed, but is still available at runtime. The skill does not change (CUA SKILL.md is different from
The upper limit of 14 KiB is only 19 bytes, no content will be moved therein). Schema, permissions, execution, events, V4 and UI remain unchanged; tools section bytes change, the first one after the upgrade
The request cache is invalidated once; the node-repl-host version is not upgraded. For the contract, see the root directory `docs/mcp-stateless-node-repl.md` §2. return:
"keeps Browser Use and Computer Use usage rules in their skills" of `node-repl-host/test/mcp-server.test.ts`.

## node_repl description delete import rules (2026-11-06)

The tool description of `mcp__node_repl__js` deletes the entire import rule sentence (`node:*` / absolute `file://` URL / bare package name is not parsed),
Only keep "Bootstrap the requested official capability in every call." Reason: The sentence is still read as module whitelist; and
"Bare package name does not resolve" is inconsistent with the implementation - `require` comes from `createRequire(cwd)` and the bare package name resolves from the workspace `node_modules`.
The import writing method of the official script is provided by the bootstrap example of Browser Use / Computer Use skill, and the model does not depend on this sentence.
Schema, permissions, execution, events, V4 and UI remain unchanged; the bytes of the tools section change, and the first request cache is invalidated once after the upgrade; the node-repl-host version will not be upgraded.
For the contract, see the root directory `docs/mcp-stateless-node-repl.md` §2. Regression: Description assertion in `node-repl-host/test/mcp-server.test.ts`.

## node_repl describes the ability to truthfully describe it (2026-11-05)

The tool description and server instructions of `mcp__node_repl__js` accurately describe the capabilities: the code runs with agent permissions and has no sandbox.
and is not confirmed by Bash's dangerous commands; and uses this as a reason to retain routing bans ("never use it for shell, file, package inspection,
or data processing work; use the dedicated tools"). The import description removes "only" and only describes `node:*` and absolute `file://`
parsing rules. The reason is that the external security assessment read the old copy as a restricted runtime and judged the loading of `node:child_process` as a sandbox escape.
The approval path remains unchanged and is not aligned. Bash: `js` is approved according to MCP high/system, there is no dangerous command matching under guarded, and it is released according to YOLO basic policy.
So the routing ban cannot be relaxed into a recommendation (MR !3499 review CR-01).
Synchronize the sandbox naming on the code side: `restrictProcess` → `protectProtocolStdio`, `createRestrictedProcessFacade` →
`createProtocolSafeProcessFacade`, vm context object `sandbox` → `replGlobals`; facade behavior remains unchanged, only protecting MCP stdio
and the host process life cycle. Schema, permissions, execution, events, V4 and UI (including approval cards) remain unchanged; tools section bytes change, first request after upgrade
The cache is invalidated once. The node-repl-host version is not upgraded: the buildIdentity of server.js changes every time it is built, and the official seed will be reset.
For the contract, see the root directory `docs/mcp-stateless-node-repl.md` §2. Regression: Description assertion in `node-repl-host/test/mcp-server.test.ts`.

## WaitForMcpServers and waiting for connecting tools (2026-10-30)

For the contract, see the root directory `docs/mcp-async-tool-catalog-cache.md` "When Request and Search/ToolSearch is closed" and "Not available during execution". link:

```text
Normal step -> mcpServerStatusFacts.pending / latch -> getTools(model) visibility (only if ToolSearch off)
         -> Sorted list by name (before WebFetch) -> Model request; latched when the main agent request contains it
WaitForMcpServers -> Session view classification -> McpPort.waitForServer (≤5 s, no reconnection, no authorization) -> Branch text, is_error when ready=false
Unregistered mcp__S__t -> The latest view has this tool: temporary registry constructs entry and executes normally
                 -> S Connecting for the first time: waitForServer (the same assistant replies share 10 s) -> Check the latest view again
                 -> Still not available: No such tool available + suffix (point to WaitForMcpServers if there is one)
```

- Definition: contracts add schema and tool name; core handler only reads the session view and calls the port, and does not directly rely on the pool. The input schema, description and result text are fixed bytes, and the full text is written in the contract; the authorization and disabled lines are required to point to the PixCode MCP settings.
- Registration: The session is registered when it has an MCP port (the same as the MCP session), and the tool list (allowlist) can exclude it; visibility is only determined by status facts and latches at request time.
- Permissions: read-only, `sideEffectScope: none`, no approval required; not concurrent, so it will not be executed in the streaming stage.
- Executor: only intervenes when the registry is missing and the name is an MCP tool; constructs the entry using a temporary registry and the same selection rules as the next step, and does not change the registry of this step or `offeredMcpTools`. Permissions, Hooks, events and result settlement follow the original path. `responseId` (assistant message id) is passed to a single call through batch/schedule for sharing the waiting budget; after waiting for the full budget, press the `updatedAt` of the connection status to record the connection.
- Events and UI/V4: There are no new event types or fields; the App is displayed with a general tool row. The `tools` list record only contains it if it is pending or latched.
- system prompt: do not mention this tool; guidance only looks at fixed names such as Skill and is not affected.
- Cache: The tools segment of a session without MCP remains unchanged; when ToolSearch is closed and there is pending, the tools segment has more, and then the latch is maintained; it disappears once after cold recovery when there is no pending.
- Sub-agent: determines visibility based on its own pending, and does not inherit latches; the timeout suffix only points to `WaitForMcpServers` in the main agent.

## node_repl frontend automatically restarts (2026-10-29)

Only change the connection recovery: the `node_repl` configuration injected by the host has the runtime source `builtin`; when the frontend process exits unexpectedly, the MCP adapter
Reuse the background recovery of remote disconnection (retain directory, restart immediately, up to 5 times), automatically restart up to 5 times within 10 minutes; enter failed after exceeding
But keep the directory and restart it the next time the tool performs admission. The directory will be cleared only if it fails.
The determination is based on the runtime source `builtin`, and the stdio server declared by the official market plug-in is also applicable.
The tool definition, schema, permissions, timeout, node-repl-host version and UI/V4 projection are unchanged; stdio MCP from other sources still directly fails.
For the contract, see the root directory `docs/mcp-stateless-node-repl.md` "Sharing, Recycling and Logging" and `docs/mcp-async-tool-catalog-cache.md` "Connection Records".

## node_repl No progress prompt (revoked on 2026-10-26, 2026-11-20)

Only change the internal part of node-repl-host: `tools/call(js)`. According to `session_id + turn_id`, the same code, the same result and the call volume of this turn will be calculated.
When the gear is hit, a line of "You may end this turn." is added to the end of the content after `toMcpRunResult`.
Schema, permissions, timeout, isError, image order, core's model-anomaly and UI/V4 projection remain unchanged.
Host behavior changes, node-repl-host upgraded to 0.6.2 (package, manifest, seed definition, SEA manifest, serverInfo).
For the contract, see the root directory `docs/mcp-stateless-node-repl.md` "No progress prompt". Regression: `no-progress-guard.test.ts`
MCP call sequence with `mcp-server.test.ts`.

## CLI/App Session Control Tool (2026-10-23)

The tool name was changed to PascalCase (2026-11-03): 12 names were changed from snake*case to `ListSessions`, `ReadSession`,
`CreateSession`, `ForkSession`, `SendToSession`, `WaitSessions`, `InterruptSession`, `RenameSession`,
App also has `ListProjects`, `OpenSession`, `SetSessionArchived`, `SetSessionPinned`. The reason is not just about perception:
The `resolveLegacyKindFamily` of `toolIdentity.ts` on the App side matches the history `kind` according to the underscore boundary, so the snake_case name is
Misjudgment - `read_session` / `open_session` is rendered as a read file card, `list*\*` is rendered as a search card, `create*session` is rendered as a write file card,
The rest fall into the bottom card and are capitalized. PascalCase has no underscore, and the `(?:*|$)` boundary of each rule is structurally impossible.
The alias is not retained; the permission rule name `session_control.<method>` remains unchanged (changing it will invalidate the user's saved approval for the second time).
Schema, permissions, result budgets, timeouts and V4 projections are unchanged, only affecting the tools section of new requests (cache invalidation once).
Pay attention to the build sequence: the bootstrap test gets the registry through the dist of `@pixcode/core`. After changing the name, you must run `pnpm build` first, otherwise the assertion will get the old name.
The specification is in [Session Control Design 0.12](../../../../../../docs/architecture/pixcode-app-control-design.md).

Unified tool names (2026-11-02): The model only sees one set of names, remove the `cli_` / `app_` prefix and do not retain aliases. share
`ListSessions`, `ReadSession`, `CreateSession`, `ForkSession`, `SendToSession`,
`WaitSessions`, `InterruptSession`, `RenameSession` 8; App hosting runtime is registered separately
`ListProjects`, `OpenSession`, `SetSessionArchived`, `SetSessionPinned`. There is only one copy of the tool declaration by name.
Enter the schema and select the running location of the trusted assembly (standalone CLI or App), and change the permission rule name to
`session_control.<method>`. Parameters pointing to existing sessions can only pass `sessionId` (each of wait
operation), there must be and can only be one of them, and it will be parsed by the trusted side and then executed along with the original authorization. CLI independent
list/read reads the native CLI session library and does not require an owner; the write tool still only works on the root hosted by this process. ToolSearch,
Deferred exposure, result budget and V4 projection are along the original link, and name changes only affect the newly requested tools segment (the cache is invalidated once).
See section 0 of the root directory [Session Control Design](../../../../../../docs/architecture/pixcode-app-control-design.md) for details.

Cross-project discovery correction: App `listProjects` / `listSessions` reads the connected source and project entry granted by Host by default,
No longer narrowed by caller item or temporary workspace. Read-only discovery scopes are separated from the `allowedScopes` of body/execution/organization/navigation;
Explicit project/workspace only narrows the search, not expands it. Add `searchScope` to strict output to clarify the actual scope and unavailable sources;
Tool descriptions should describe title substring matching, full-text search without text, and require interpretation of empty results by receipt range. Select schema and by run location
deferred exposure is unchanged, all App result schema synchronization core, reverse RPC, tools and real playback assertions.

Subsequent correction: Projects within the same Host are not used as operation permission walls, `allowedScopes` is bound by Host; reading text and opening the interface can be across projects.
The remaining operations reuse the original tool approval and owner guard. By default, unarchived files are searched first, and archives are explicitly searched if there is no target; no implicit recheck logic is added.

End-to-end coverage completion: 12 App-hosted and 8 independent CLI tools verify the results one by one through the actual tool entrance, inheriting the existing owner, approval and persistent storage. App cross-session sending must be injected into the source session by a trusted host, and the canonical input is persisted and projected to the existing bubble source prompt; recovery and mobile phone reading maintain the same source, and non-user sending cannot be defaulted to the user's personal input. The test first covers the missing regression of the sending source, and then repairs the necessary wiring; the model fixture only determines the tool request and does not replace the tool results or business status. The text pagination of `ReadSession` starts from the earliest message and is read backward using the cursor. The default tail window cannot be reused, resulting in missing messages on the homepage.

Implemented by root directory [Session Control Design](../../../../../../docs/architecture/pixcode-app-control-design.md).
There are 8 independent CLI registrations, and there are 4 unique App registrations for the App hosting runtime; the running location comes from a trusted assembly and does not accept model parameter switching.
New tools are deferred built-ins, declaring strict input/output schema, searchHint, readonly/side effects, permissions,
Result budget, timeout and cancellation; handled along public executor, ToolSearch, tool lifecycle and V4 projection, no new UI special cases are added.

```text
Tools for standalone CLI → CliSessionControlPort → native CLI session library / standalone CLI owner
App Tools → AppControlPort → Private Reverse RPC → Host AppControlService → Original Business Owner
                         ↓
             Contracts, pure rules and respective use cases of @pixcode/session-control
```

CLI/App respective tools operate the root session and do not replace the subagent Agent/SendMessage/Task tools. Source session,
workspace, trace, toolCall and permissions are injected by runtime; the target scope is rechecked by the host, and the self-reported input is not trusted.
approved/clientMode/owner. Target session permissions are not inherited from the caller bypass; cross-session reads are world-touching,
Dispatch execution cannot be declared in a `session` scope that is protocol-only.

create/send returns admission credentials; wait is closed based on the facts of the corresponding operation. Timeout/cancellation only releases the wait and does not stop the target.
CLI durable input reuses pendingCommands after acceptance and before TurnStarted to issue the exact commandId; start, reject,
Removed by the same owner when canceling, to avoid empty snapshots being misjudged as unknown after ACK. The projection does not take over the input queue, and the restart will still end with the discard fact.
interrupt verifies execution identity; busy queuing and idempotence are determined by the existing owner, and the new core does not save the second queue.
The request summary of the App control command is attached to the original CommandInbox entry, and is returned with the key correction text/execution strategy
`proto.commandConflict`;issuedAt, CAS water level and rotation authentication do not participate in the summary, and complete conflict verification is not claimed when the cold return source only has ACK.
App control forks reject CLI atomic bundle commits with session approval or non-build/Plan history configurations; normal UI forks retain the original behavior.
App read/send does not navigate, and the UI navigation port is used only after explicit open. When the host is not bound or the standalone CLI owner cannot be confirmed
Returns explicitly unavailable and does not bypass mailbox, direct writing to the library, or repeated recovery.

The test first covers the core use cases and port contracts, and then covers tool registration/exposure, permission/context transparent transmission, and real CLI/Host
adapter, reverse RPC and desktop/mobile navigation. Standalone core testing is not a substitute for real owner routing, cold recovery, and UI E2E;
The new case enters pending according to the root directory life cycle workflow and will not be automatically corrected.

## Session control: Retry identity when the receipt is not returned, and the registration conditions of ListModels (2026-11-05)

Specifications can be found in the root directory [Session Control Design 0.15](../../../../../../docs/architecture/pixcode-app-control-design.md).

**Retry identity. ** 0.14 Let the tool layer inject `retryOf ?? toolCallId` as the request identity and return it in the receipt, but the call is in the handler
There is no acknowledgment when there is a timeout or cancellation before returning, and the model cannot get the identity and can only make a new request, so the session is re-established or the message is re-sent. link:
`ToolEntry.describeUnsettledCall(input, toolCallId)` (optional) → execution period of call-runner `catch` → only for
`ToolTimeout` and `ToolCancelled` are called by two CoreErrors → Generate new errors of the same type (copy type, context,
cause, stack, do not change the original object) Append the description to the message → `createErrorResult` → The error text is visible to the model. Session control only gives
Writers that accept `retryOf` declare it, giving `requestId=<id>` in the specification. The remaining tools are not declared and the behavior remains unchanged. permission stage
Cancel returns before handler, not through here. Cancellation of copywriting no longer requires "reconciliation with original identity". Tool schema, permissions, results
The budget remains unchanged; the failure text only adds one sentence during timeout/cancellation, which does not affect the tools segment bytes.

**ListModels registration conditions. ** It is not in `DYNAMIC_WORKFLOW_TOOL_NAMES` (cold recovery criterion `isDynamicWorkflowToolName`
Keep it from being counted as passing through the workflow), but add an additional condition to the registration gate: `includeDynamicWorkflow === false` and
Skip when `sessionControlKind === undefined` - at this time its two consumers (`CreateWorkflow`, `CreateSession`)
Neither exists. It is not controlled by the grayscale switch when session control is present; it registers as usual when grayscale is on. The tools section is only in "Grayscale Off + No Session Control"
There is one less deferred tool in the session.

Regression: `packages/core/tests/runtime-tool-allowlist.test.ts` overrides `ListModels` in three
`dynamicWorkflowEnabled` value, registration result under session control (including branch refresh); `tests/session-control/`
Overriding the timeout and cancellation error text brings back `requestId`, and undeclared tools are not affected.

## Plug-in Agent source file location (2026-10-20)

The plugin profile of `Agent` follows the actual source path in the component discovery results: plugin directory / manifest directory
→ `PluginComponentItem { name, path }` → `loadPluginAgentTemplates` → Namespaces and naked name aliases
→ Agent tool execution. frontmatter `name` can be different from the file name; the name must not be reconverted to a file path.
Descriptive components with missing paths are not loaded, and source files are unreadable and diagnostics are retained; no new paths or independent registries are added.
Tool schema, permissions, execution snapshots and UI/V4 projections are unchanged. See [plugin Agents specification](../plugin-compat.md#agents) for details.

## Draft MCP UI Full Access (2026-10-19)

Approval card → existing interaction broker → runtime authorization → authorization event → V4 projection → owned draft Composer.
The session subline is not written in unpersisted drafts; existing persistent Promise is reused when authorization is interleaved with initial/external activity persistence.
Retry to fix the original authorization event and target set, and the formal session retains the original transaction; the first batch saves the same session according to the current permissions.
The tool schema, execution permissions policy, foreign keys and continuous/replayable delivery remain unchanged. Tests cover real SQLite,
Concurrent persistence, release retries, draft status and first release, product contracts can be found in the root directory `docs/plugins/draft-mcp-ui-session-spec.md`.

## Automation self-pause tool CronPauseSelf (2026-10-16)

Added deferred built-in tool `CronPauseSelf` for the automation execution wheel to pause when the stop condition of prompt is met.
The task of this round. Link: contracts `CronPauseSelfInputSchema` (strictly empty object)/
`CronPauseSelfOutputSchema { paused, id, message }` → `AutomationPort.pause({ id })` → handler →
bootstrap `automation/pause` → Host `AutomationService.pause`. Target id only gets
`ToolExecutionContext.automationId`, by turn-tools / streaming coordinator / batch runner / call runner
Transparent transmission from `RegularTurnLoopState.automationId`; model input does not contain id, handler returns when identity is missing
PermissionDenied and the port is not called.

```text
Host admission automationId (only accepts explicit injection for scheduling and dispatching; inputId/runId are just tracking fields and cannot restore permission identity) -> RegularTurnLoopState.automationId
  -> getTurnTools: Hide CronPauseSelf when there is no automationId (provider tool, ToolSearch directory and announcement have the same origin)
  -> executor options.automationId -> ToolExecutionContext.automationId
  -> CronPauseSelf handler -> AutomationPort.pause -> { paused }

busy admission
  -> PendingTurnInput / TurnSteerQueued save the same automationId
  -> QueueItem projection and editing remain intact
  -> Explicit playback when sendQueuedNow is raised automationId
  -> New RegularTurnLoopState restores same identity; disables re-inference from inputId/queryId/denylist
```

Permissions `automation.pause`, riskLevel low, no approval required, sideEffectScope workspace, non-read-only, non-concurrency safe;
Reuse timeouts, result budgets and cancellation declarations of Cron tools, searchHint see [19-tool-search.md](19-tool-search.md).
Only registered when `includeAutomation` is included; does not include `AUTOMATION_MUTATION_TOOL_NAMES` (core/bootstrap/
services (three places), otherwise the execution wheel will hide it, and the three denylist criteria of the old Host will also be invalid; do not enter
`SORTED_PROVIDER_TOOL_NAMES`. The session denylist of remote workspace is added to this tool. `CronCreate`
Add a sentence to modelInstructions: write prompt when the user gives a stop condition, and call `CronPauseSelf` when the condition is met.
When the old Host returns `-32601`, it ends with a tool error and does not fall back. Paused conditional writing races with scheduler writeback.
`docs/automation-edit-status.md` (repository root directory). Test coverage handler identity source, no identity rejection, visibility matrix,
Executor transparent transmission, ToolSearch directory and bootstrap protocol requests.

## Bash temporary output path isolation

Main application and workflow child runtime assembly tmp parent directory → execution adapter actually prepares named output files →
When unavailable, reuse the original storageRoot file preparation → determine the unique output path → existing front and back execution, progress, results and file entries.
The model schema and App protocol remain unchanged, and stdout/stderr still writes fd directly. Covering downgrades, cancellations/closures and preparing for competition,
Front-end and back-end path consistency, Windows native search self-reference and named file retention after crash; historical output is not migrated.
Storage statistics are still limited to existing data roots, the complete contract can be found in `04-bash.md` and the root directory `docs/tmpdir-storage-paths-spec.md`.

## Customize Agent Memory tool projection (2026-10-15)

Runtime derives effective tools from the current parent Agent definitions snapshot, starts configuration, injects readers and Hosts
Profiles loaded in each round must go through the same projection. When Memory is enabled and allowed to be used, the memory scope is declared
And explicit tools profile completion Write/Edit; undeclared tools maintain inheritance, disallowedTools and permission filtering
Still in effect. The original snapshot of the host is not modified, the tool is not cached across rounds, and the delay or retry is not increased. Regression checks three configuration sources,
Continuous parent wheel, Memory close and disable tools; Desktop MEM08 verifies that custom-agent actually writes to the Memory file.

After the merger, the registration tool result settlement, channel reply and blank space fill the module boundary of the entrance; the original contract and public path are reused without changing the tool execution and persistence behavior.

FillWorkflowHole inherits the deferred classification of non-resident built-in tools; ReplyToChannel is no longer registered by default.

Local search name is `LocalToolSearch`, Native is still `ToolSearch`. contracts name constant →
Registry alias for a single handler → Request exposure with structured history/announcement projection → same executor/permissions/Hook.
Mode switching takes effect on each request to prepare and does not modify the shared registry or persistent identity; old history, compact and cold recovery
Adhere to the original findings. Synchronization packaging instructions, loading feedback, error prompts and real provider wire regression, see for details
[Three request projections](19-tool-search.md#local-toolsearch-and-three-request-projections).

UI press `ToolSearch` / `LocalToolSearch` to select the same search card with two names, icon, copy and non-expandable behavior
Totally consistent. The identity of the original tool is retained from the beginning to the end of the parameter flow; the renderer is compatible with the new name to avoid falling into
Generic JSON card. TS14 controlled flow uses `LocalToolSearch` to verify parameter occupancy and stop status.

The common `Query forms` of ToolSearch / LocalToolSearch clearly do not support regular expressions and are given at the end.
`shell terminal execute command` Example of space-separated keywords; query parameter description synchronization indicates that regular expressions are not supported.
Only the visible copy of the model is updated, and the original search algorithm and input structure are used; the Native / Local final provider wire is verified.

Local ToolSearch describes the calling method of `DeferredToolCall {name,input}` after explicit search, using only a short
Deferred tool call example description (now TaskStop, parameter values ​​are placeholders); resident tools are still called directly. Only update the Local description through the existing exposure portal.
No changes to Native copy, result formats, or execution protocols. Verification of sample parameters and final wire of CLI/PTY cold recovery,
For the contract, see [model visible copy](19-tool-search.md#model-visible-copy).

Local item-by-item feedback and compact improvement: Reference projections are visible and defined before calling the batch according to the model, and the schema is newly expanded.
The result will give the calling guide in tool_result, and the pure duplicate result will give the loaded reminder. It is found that scanning while reading valid compact
Checkpoints; Exposure, Search, Announcement and Packaging Access
Share the improved classification and restore the discovered tools as ordinary tools after successful compaction. Keep real references persistent,
Native/Off, execution lifecycle, and Continue record chains are unchanged. For details on acceptance, see [ToolSearch spec](19-tool-search.md#local-item-by-item feedback and -compact-post-improvement).
Loaded reminders are wrapped using the public `<system-reminder>` within tool_result; no attachment is generated,
The MCS switch does not change its position or role. Verify the number of prompts corresponding to the final request and mode of hybrid/pure duplication/cold recovery.
The deferred definition expanded for the first time is merged and appended to the same tool_result with the Loaded call guide to clarify the top-level name/input;
Use `Call it now` for a single tool and `Call them now` for multiple tools; keep the same for the rest.
`<tool name>` placeholder, precise name guide and plural ending;
It only strengthens the model action guidance, does not change the execution, result success status or loaded reminder, and does not promise that the definition will be permanently valid.
When reusing reference projections, Local no longer prompts for success outside of derived results; Native maintains the original prompt. Actual request, Continue/compact
Records share the same projection tag and do not change resident selection, Native/Off, or historical persistence. Verify multi-tool deduplication,
The final wire for hook sequencing, MCS, compact promotion and cold recovery of real processes.

ToolSearch completes four items: Native effective search results are derived successfully after the entire batch of tool_result; no deferred parameter is found
Bugfix for exact select, current schema, and schema calling method; announce use of strict source attachments to participate in MCS and
Preserve incremental metadata; MCP select supports raw/normalized short names. Reuse existing traversal, persistence and execution chains,
Maintain callID, user/media attribution, Continue/compact and desktop/mobile delivery boundaries. historical definition snapshot and
unavailable schema retains extensions and does not add storage fields or change reference filtering. The contract is available at [19-tool-search.md](19-tool-search.md).
The request record of Continue/compact is reconstructed and reuses the effective search result callID of this projection to avoid missing the derivation success prompt;
No historical scans, deep copies or storage fields are added, and the actual request and execution chain remains unchanged.
The parameter error of the deferred tool was not found. Keep the complete error correction paragraph: explain the relationship between definition not loading and parameter type degradation,
Then give the exact select and current schema; only Local appends the wrapper call instructions. Full text return while protected
The existing behavior of raw validation errors and found/Off/non-existent tools does not change access or execution.

ToolSearch removal/restore announcements only describe current availability and do not infer MCP connection status or reasons for changes.
Incremental comparison, persistence, compact and permission filtering of normal and restricted turns remain intact; precise copywriting test coverage
Built-in tools recovery, MCP grouping, 30/31 deleted names and mixed additions and deletions ensure no unproven reasons are attached.

App Settings ToolSearch mode: Configure schema/patch -> Local or remote Host preference response -> Bootstrap
runtime-materialization -> runtimeConfig.toolSearch. Only value in new/cold recovery, hot recovery and existing draft
Not updated; inherited by fork/child Agent. CLI parameters, tool protocols/executions/history are unchanged. Verify that the Settings UI is saved to
Real E2E for the final provider wire, as well as legacy field defaults, master-child scopes, cold recovery, and Host authoritative sources.
Default Off (the App default was changed to Auto on 2026-11-05, and changed back on 2026-11-09; this build has not been officially released and will not be migrated;
CLI defaults to Off (always unchanged); the bottom of the setting line displays the usage risk when the experimental and native mode provider cache support is insufficient, consistent in Chinese and English,
Does not overwrite user-saved patterns. Reuse the description area at the bottom and verify that it is turned off by default, the description is visible, and the original save/restore link is available.

Resident list expansion (2026-11-05): TodoWrite, WebFetch, and WebSearch remove `shouldDefer` and become resident tools;
submit_result also removes `shouldDefer`, which only injects `workflowSubmitPort` actor session registration,
So only resident in the actor session. Link: handler metadata → `isDeferredTool` category → request exposure/announcement/
Search directory/DeferredToolCall access same source changes; execution, permissions, budget and V4 projection unchanged. ToolSearch description
Both examples naming TodoWrite have been changed to TaskStop (the parameter value of the Local call example is a placeholder). Verify first round list of real built-in directories with Desktop ToolSearch E2E.
See [19-tool-search.md](19-tool-search.md#Tools and Agreement) for the contract.

The Local ToolSearch extension follows the real reference and discovery checkpoints of [19-tool-search.md](19-tool-search.md).
`--toolsearch-mode` replaces the old enable flag; Local merges and expands consecutive references into functions text in the result,
The tools between two compacts do not increase with the search discovery; after successful compaction, the checkpoint tools are promoted to ordinary tools. DeferredToolCall uses `{name,input}` to forward only the currently allowed deferred
Targets are normalized to common target calls in public access; internal history and persistence only increase the modelCallWrapper literal,
Request export to restore original packaging and delete duplicate saved modelToolCall input. V4 scheduled finalizes target identity;
When the flow is cut off and not scheduled, tool_call_closed already exists. It only completes the target name and input of the packaging tool line, but does not advance the business status.
Todo/microcompact/tool ​​card reuses ordinary call judgment. Focus on verifying original parameter isolation, scheduling/permissions/Hook/media/turn-stop,
The original life cycle from pending to final state restorage, cold recovery/branch, six-way mode switching and Continue/compact.
No schema snapshots are saved, no new schema reminders, DB migrations, or test-specific production interfaces are created.
Core event timing remains the same as the original stream; the App shares the render unit and hides the DeferredToolCall of inputStreaming.
After the complete target identity arrives, the original card and display settings will be retained; direct tool preview and packaging failure/stop display will remain unchanged.
The presentation layer does not infer the admitted target from the half-package parameters. Verify No Scheduled
Outage recovery, real-time and cold recovery identities, common tools and failure event isolation, continuous/replayable full row updates.
Reference filtering within the request shares a historical projection with Local expansion; only the tool results of actual changes in content are copied.
The same tool definition is encoded only once within this request. The discovery collection is still scanned independently first, and finally the provider renders
Keep isolated copies; do not change announcement timing, reference order, or introduce cross-request caching.

ToolSearch's default off, explicit mode overrides, structured references and cold recovery contracts see
[19-tool-search.md](19-tool-search.md). Discovery states are derived only from real results and valid compact checkpoints;
Turning off only modifies the request projection, does not add database table columns, and does not change MCP initialization or master-sub permission boundaries.
Public tool metadata accepts both existing string modelContent and ToolSearch structured arrays to avoid failed MCP
The tool loses display during V4 transcript cold recovery; ToolSearch write and discovery recovery still strictly verifies the array.
Request assembly unified execution of ToolSearch preparation via `prepareRuntimeProviderRequest`, main/sub-Agent,
Goal, Memory, and Compact provide their own complete tool catalog; message projection no longer implicitly guesses the enabled state.
Media remains an independent link; the announcement is submitted by the original historical owner during the normal reminder stage and then the request snapshot is taken, pure max-token
Continue does not check or generate announcements. Compact independently rebuilds announcements based on tool scope that preserves history and continues execution;
Request preparation only projects existing announcements. The announcement text and incremental metadata are persisted with the hidden synthetic history.
fork/resume/rewind restores in situ according to the valid history without adding session-level cache. Verify rewrite deduplication, supporting wires, Goal SQLite status, and recovery boundaries.
Retries are truncated according to the canonical original input ID. Hidden reminders such as announcements and Todos cannot become retry boundaries; regression check model requests and cold recovery do not have repeated inputs.
Announcement metadata only records addedNames/removedNames/readdedNames increments; deduced from retaining historical order
The complete list of currently announced and previously announced columns, and the text and metadata have the same source. Deletion is judged by the full scope tool pool,
Avoid compact to retain the missing names at the end of the increment, and deferred to alwaysLoad to avoid false positive deletion. Built-in deferred tool
Complete searchHint without changing search ordering, real references, or discovery checkpoints.
Built-in tools only Agent/AskUserQuestion/Bash/Edit/Glob/Grep/Read/ReportFindings/Skill/ToolSearch/Write
The resident qualification is retained; tools outside the list declare shouldDefer in their respective metadata and do not add a classification mapping layer.
ReportFindings has not yet been implemented, and the Task compatibility entry continues to be hidden from providers; registration, grayscale, permissions, and execution remain unchanged.
Covers the first round of exposure, search loading and closing rollback of the real built-in directory; MCP and provider native tools maintain the original rules.
Native ToolSearch uses the default configuration for its provider description, parameter description, and addition, deletion/restoration announcement copy.
Announcement inherits 30 deletion name threshold,
MCP server grouping and ambient prompts; only modify the model copy and do not extend the MCP life cycle or announcement status.
ToolSearch's provider schema marks query/max_results as required; the execution chain still passes first
Runtime schema supplements the default value of 5. Verify the actual execution results of final wire required and max_results omitted.
ToolSearch's quote blocks do not participate in ordinary text truncation; the resulting budget projection preserves quote and block order, restricting text only
(Hook text is an attachment after the batch and is not included in the tool result). Display content and byte statistics derived from final block, completed metadata and cold recovery
Keep true results; covers searches over 100 KB, batch select, Hook, and SQLite recovery without tightening the input range.
The Compact summary request uses the same tool directory as the main loop, does not select based on the ToolSearch status, and does not set a threshold for the number of tools; the regression covers disabled, alwaysLoad, and Runtime requests with more than 100 tools.
The `.mcp.json`/manifest of the plug-in MCP must retain `alwaysLoad` when converted by each transport configuration;
The verification plug-in discovers the transparent transmission of the final request schema without changing MCP initialization, authentication or tool permissions.
App MCP configuration to protocol DTO also retains boolean `alwaysLoad`, covering stdio/HTTP/SSE;
Fields are not generated for unconfigured or illegal values, JSON transport is verified against existing strict protocol schema, and session configuration paths are not expanded.

2026-09-18 ToolSearch test completion: PTY force/resume/continue uses real terminal input; dynamic directory and
tail continuous compact Use independent Runtime/HTTP integrated fixture,cover streaming on/off And check the original history.
For the macOS and Windows native process evidence and the boundaries of mobile phones to be verified, please see the root directory coverage matrix; the product entry will not be changed.
On the same day, executor execution boundaries, real Hook results, SQLite cold recovery, search subdivision input, and open status null references were added.
Projected single test. E2E/unit testing is not allowed to modify the production implementation or add a dedicated entrance for testing; only reuse existing dependency contracts.

## MCP dynamic directory and real-time search

For the complete contract, see the root directory [dynamic MCP spec](../../../../../../docs/mcp-async-tool-catalog-cache.md). When changing the MCP tool link, check the following links:

```text
Configuration events -> full configuration snapshot -> session reconcile -> pool lease -> adapter connection record
Normal step -> fixed snapshot -> registry -> deferred_tools_delta -> model request
ToolSearch -> Live directory -> Limited wait when no match -> tool references
Execution -> classifyServer admission -> late binding to current client -> reconnect and try again when session expires/connection is closed
```

- The configuration identity is unified using `mcpConfigKey`; the availability is determined by `classifyServer`, and the directory, status facts, execution access, error text and cancellation reason are not judged separately.
- The model tool calls unfixed connection identity; MCP App calls fixed connection identity and generation without retrying.
- The status facts are pending, needs-auth, and failed, and are merged into ToolSearch delta; compact reconstruction does not write the status, and does not calculate revocation. The old `mcp_server_status` is only retained in the history store and is no longer projected to the model. Only status announcements do not write strict `toolSearchAnnouncement`. The reader presses "one of the two keys" to identify the announcement. ToolSearch is closed by `WaitForMcpServers` prompting for connected servers (see next section).
- Native delivery record: deferred only records referenced definitions, resident MCP definitions are frozen when they first appear; sources only save serverName/toolName.

## Skill common name buried point (2026-10-14)

All `agent_step`s with `tool_name=Skill` increase `skill_name`. does not extract the request name of the schedule input,
After parsing, the Skill handler provides the real `metadata.name` through the existing metadata callback, along with
`ToolCallResult/Error → tool.lifecycle.skillName → agent_step.skill_name` passed.
Use `unknown` when it fails/rejects/stops before loading, the name does not resolve, or it does not comply with telemetry name rules.
CLI fact, UI compatible metadata and final `/report` share name verification, prohibiting any request parameters from entering telemetry;
Acceptance of the final HTTP request body covers paths, URLs, newlines, impersonated credentials, and very long strings.
No adjustments to model input and output, permissions or tool execution; no new state owner, desktop continuous and mobile replayable
The boundaries remain unchanged. Fields, compatibility and acceptance can be found in the root directory `docs/monitoring/skill-agent-step-telemetry.md`.

## TaskStop search failure prompt

When `TaskStop` misses a precise search, the following model-visible errors are uniformly returned; no prefix matching or ID format verification is added, and running tasks are not listed:

```text
<tool_use_error>No task found with ID: <id>. This lookup failure does not mean the task has completed or stopped; use the full task_id returned when the task started to stop it.</tool_use_error>
```

link:`background_task_not_found → handler Return failure (errorCode: 1) → executor Package → model isError: true`.
A failed lookup does not prove that the target task has completed or stopped; the model should use the full `task_id` returned on startup.
Task ended (`Task <id> is not running (status: <status>)`, 3) and missing `task_id` (`Missing required parameter: task_id`, 1)
Failure is also returned by the handler and wrapped by the executor, and the text remains unchanged. `Task <id> cannot be stopped` is still an exception thrown without packaging.
Stopping behavior, schema, permissions, protocols and app interactions after a full ID hit remain intact.
Regression covers failure scripts for short IDs, unknown full IDs, and model error flags, and preserves successful stops and other failed branch assertions.

## Planning and Todo dynamic reminders

Plan complete, short and exit reminders and Todo reminders are counted from message history, and continuous silent reminders are judged based on message history and entry time (2026-11-15
(change to 60 seconds from now on), the link is message history → reminder formatter → runtime attachment → provider projection,
Reuse persistence context carriers and recovery links.
See 16-plan-mode.md and loop/meta-user-context.md for details. Tool schema, approvals, execution, events, and desktop/mobile UI remain unchanged.

## Sub-agent environment and model context sharing

The environment and execution model of ordinary children are passed through the same section assembler as Main → runtime announcement →
Persistence history → provider projection is issued, see loop/meta-user-context.md for details. Agent schema, description,
Permissions, tool set, results and desktop/mobile display remain unchanged.

## Prompt for missing source of dynamic workflow

The fields of `CreateWorkflow` and `EvalWorkflowSnippet` are all optional. When the parameters sent by the model are not legal JSON,
adapter remembers `model.tool_input.normalize_failed` and restores it to `{}`. `{}` can pass the schema of these two tools.
Subsequently failing on "exactly one source" of `validateInput`. The old copy combined "give more" and "fail to give" into one sentence
"Passing both, or neither, is ambiguous", the model written with `code` cannot read the reason, and will be resent as it is.

Now the two situations are separated: use `*_SOURCE_CONFLICT_ERROR` for one more source; none of them are used
`*_SOURCE_MISSING_ERROR`, followed by the shared `WORKFLOW_SOURCE_MISSING_HINT`, indicating the call that failed to parse
Empty on arrival, common causes (unescaped `\` or `"` in inline source) and ways to change `path`.

link:`adapter {} recover → executor schema pass → validateInput return 400 + copywriting → model isError: true`.
Schema, normalization, permissions, hooks, handlers and UI remain unchanged; `AmendWorkflow`, `SaveWorkflow`, `FillWorkflowHole`
There are required fields. The air conditioner failed in the schema first and is not in this scope. The regression covers over-give/no-give/only for the two tools
`timeoutMs` has three input parameters, and the executor asserts `{}` to get the missing prompt without popping up the confirmation window.

## Background execution during idle time (under implementation)

According to the root directory `docs/off-peak-task/background-lifecycle-plan.md` implementation: Agent explicit, profile default and timeout transfer to the background,
SendMessage running delivery/final state recovery, and Bash explicit/timeout background reuse common tool chain.
Ticket lifecycle is executed independently of the tool: 3102 makes subsequent model requests wait for new tickets and local Bash continues to save output;
Ticket exchange only retries model requests for which results have not yet been submitted, and does not replay the tool or the original prompt. Continue to receive existing notifications after the main round ends.
After real user input takes over, the new background round reads the Session Selection; the running sub-round retains the current round model.
Input schema, permissions, result budgets, notification wrapping, subwheel Bash cleanup and desktop/mobile delivery boundaries are unchanged.
Limitations on Workflow, recursive idle/scheduled tasks, and automatic memory retrieval are retained; restarting does not restore background processes or notifications.
Verification covers ticket exchange concurrency, old ticket lateness, user takeover, stop and task cancellation, background notification reaching the boundary and interaction between both ends.

## Cold open history is displayed first (2026-10-09)

Persistent tool summary is displayed by existing V4 reducer before runtime initialization; tool details, attachment reading, App interaction
Wait for runtime ready with execution entry. Tool declarations, model visible inputs and outputs, permissions, and execution semantics remain unchanged.
If the initialization fails, the history is retained, and the complete resume hook is reused for explicit retries. See the root directory for status and transfer boundaries.
`docs/v4-refactor/17-cold-resume-runtime-activation.md`, desktop continuous and mobile replayable
The same publisher is still reused, and each maintains the existing sequence number recovery semantics.

## Session attribution of tool internal model requests (2026-09-30)

The internal model request of WebSearch and WebFetch processing inherits the host of the initiating tool.
Session type, remove the `modelRequestSessionType: "other"` of the call point; it is uniformly bound by the runtime model handle.
`querySource` continues to express tool usage. (The original ReadSessionContext extraction request has been deleted with the tool, 2026-11-03.)
The link is runtime model handle → tool handler calling context → adapter → provider HTTP header;
Only the observation classification is adjusted, and the tool schema, permissions, execution, cancellation/timeout, tool result, UI and remote delivery remain as they are.
Covers runtime tool calls and model boundary testing. For contracts, see the root directory Agent model request attribution Header spec.

## Agent listing attachment（2026-09-14）

The directory of Agent description is migrated to the persistent `agent_listing_delta` attachment; only directs the model lookup session.
The runtime shares the incremental collector for normal requests and compact recovery, deduplicates according to the effective history, and uses no I/O definitions
The read entry is reserved for future additions and deletions. Tool parameters, execution, permissions and desktop continuous/mobile replayable delivery remain unchanged.
The final role/order is determined by the existing universal attachment rearrangement, MCS and position verification; no source special cases are added or universal anchors are relaxed.
For contract and hierarchical coverage, see the root directory `docs/subagent-listing-attachment.md`; I21/SA retains four types of profiles, MCS uses one to represent scenario acceptance, and the incremental/recovery/failure path is directly asserted by focused tests.
description Use streamlined baseline copywriting: complete SendMessage continuation and execution by agent ID
Model/reasoning/tools defines the source description (`.pixcode/agents/*.md` frontmatter) and removes the concurrency prompts that are duplicated in the first listing; execution, background default and isolation remain unchanged.
Host, Settings and independent CLI scanning of user/project customized agents are limited to direct files in the agents root directory.
Consistent with depth:0 monitoring; plug-in recursive discovery remains unchanged. Deep files do not enter listing or execution definitions, and parent wheel snapshot and resume boundaries remain unchanged.
Directory metadata is verified and copied during recovery and historical write/replacement boundaries; request collection of name additions and deletions of read-only valid delta,
Avoid repeated verification of allocations, no introduction of caching, and no changes to illegal data processing and provider-visible contracts.
Addition and deletion calculation directly traverses the notified collection, and is sorted only after changes; automatic compression is only performed after passing the threshold and rapid-refill judgment.
Read the listing tools collection. Ordinary requests still read the current tool independently after MCP initialization, and filtering and error propagation remain unchanged.

2026-09-29 staging merge: retain the Guarded unified approval life cycle, reuse the `applyInputAdjustments` of the workflow after approval and rule authorization are completed, and pass the actual adjustments to the handler/result. The model/concurrency adjustment of the workflow confirmation window takes effect in both build and guarded; the dangerous Bash user-once, Hook re-judgment, cancellation and persistence rejection contracts remain unchanged.

2026-09-24 Autonomous mode batch deletion supplement: only expanded Guarded matcher, rm is recursive or explicit batch, Git clean is the effective force; new CMD rd/rmdir /s, del/erase, POSIX/Git Bash find -delete, CMD/Git Bash Robocopy /MIR or /PURGE. True dry-run/standalone help exemptions and dialect boundaries are preserved, find does not analyze exec payloads, Robocopy does not read JOBs, and wrapper is still env/time/sudo only. Add internal unreferenced glob facts word by word, without changing the dynamic semantics of other rules. Reuse Bash capability → PermissionService → executor/broker → provider tool_result; no new approval branch, public schema, status or UI is added. Seven types of identification of positive and negative examples, controlled approval/denial/YOLO, native isolation directory semantics and independent pending Desktop closed loop are respectively accepted. For details, please see this supplement of the root Guarded spec and DCA-V1-19..25.

This round of identification returns: CMD's built-in deletion accepts adhesion switches (`rd/s/q target`, `rd target/s/q`), and word segmentation keeps quotation marks, redirections and other commands unchanged; Robocopy distinguishes between `/c/...` drive letter paths and switches under Git Bash; rm's dangerous option existence and potential deletion targets are scanned separately, taking into account the semantics of options after BSD's first target (`rm first --help` is a batch deletion). Only the command parameter attribution is modified, and matching evidence and native isolation directory results are verified in pairs; the approval core and general option scanning strategies remain unchanged.

Follow-up scope confirmation: only fix the declared BSD find `-d/-x` prepended options, keep the starting path stage, avoid early return at `.` and miss reading `-delete`; predicate parameters, exec payload and unknown arity bounds remain unchanged. Robocopy's bare glob file filtering parameters temporarily list known coverage limits and do not extend its dynamic word processing.

Background Bash details: Added read-only `v4/conversation/backgroundBashOutput`, through runtime authorization and
execution port Fixed tail read 8 KiB; no calls to TaskOutput, no changes to model tools, execution or notification contracts.
For details on on-demand polling, pause following and final state retention contracts, see the root directory `docs/background-bash-output-details.md`.
After the child session is cold restored, the output query will be executed along the existing session/ancestor adapter according to the workId, and only unavailable will continue to be searched;
Always use the original sessionId to verify ownership, read errors and unsupported are returned as they are, and no runtime or migration tasks are created.
Detailed query only returns fields required for status, output and file entry, and task records only retain Bash type tags; required facade
Called directly, optional capability boundaries remain unsupported. The host debug log is successfully polled and reused, and the failure level remains unchanged.
The encoding is parsed by `run()` once and passed into the task record to avoid repeated record creation and synchronization detection of Windows code pages;
Overrides foreground, explicit/timeout background, start, and cancel before start, keeping existing output, event, and UI contracts.

2026-09-08 Bash shutdown: Automatically stop after direct writing and still settle first; adapter close refers to the registered cleanup handle,
Wait for the SIGKILL upgrade and actual tree killing to complete. Verify descendant cleanup with standalone Node without additional keepalives; normal root exit,
Events/protocols, Desktop continuous and mobile replayable all maintain their existing semantics, see `docs/bash-background-parity.md` for details.

2026-09-08 Bash progress scheduling: Shared interval according to Node process/internal polling cycle, independent subscription and tail reading of tasks; released when the last subscription exits. Keep the per-task 5 GiB watchdog, the protocol/display remains unchanged; the test covers sharing, handover, concurrent reading and late results, Desktop BG14 retest.

2026-09-08 Desktop: The Bash final state passes the bounded header, truncation flag and reserved file path through strict `bash_output` display; the interface displays partial output prompts and file entries, and the running state hides the number of lines/bytes. Provider content and TUI remain unchanged, see `docs/bash-background-parity.md` for acceptance.

## Bash full file and real-time preview (2026-09-07)

For the current execution contract, see the root directory `docs/bash-background-parity.md`: Ordinary Bash large output retains the complete file and returns
Header summary and path; produces 5/100 row preview and row count estimate per second from 4 KiB tailwindow.
`ExecutionEvent -> ToolCallProgress -> legacy schema / V4 ToolCallRow.outputPreview`
Bounded previews must be passed in their entirety. Final state/background cleanup preview, reject late events, subagent mirror tool that does not materialize parent session.
Desktop continuous and web replayable maintain the existing delivery boundaries; 2026-09-08 retain Desktop shared Execute renderer rendering according to user final requirements, and the TUI remains unchanged.

## Feishu topic original text review

2026-11-03 Deleted: The original topic text is provided by historical attachments, and resource reading is changed to `ReadTopicResource` (see "Delete ReadSessionContext, add ReadTopicResource"). The following is a historical record.

`ReadSessionContext` adds read-only `topic` strategy and paging cursor. This policy forces the target to be the current session, only reads archived topic messages from trusted input metadata, returns the original text and covers gaps by message ID or keywords, does not call the extraction model, and does not treat the user text as an identity. The original relevant/handoff remains compatible; the output continues to use unified budget, trace, tool result persistence and UI projection. The test covers cross-session rejection, original text deduplication, paging and gaps, and synthetic results are not used to replace real Feishu verification.

2026-09-22 SaveWorkflow traceability field: Add optional `run_id` to the input parameter (which run this definition is extracted from).
It is **not the third text source** - the text can still only come from `script` or `script_path`, placement, permissions, confirmation window, results and
The budget is unchanged verbatim; the handler does not read it. The only function is to let the GUI connect "this run has been saved" back to the completion card.
(`docs/dynamic-workflow/transcript-and-notifications.md` "Which workflow a run is saved as").
The provider's visible JSON Schema has an optional string field; old clients and old CLIs will be absent if they do not send it, and the behavior remains unchanged.
The two new GUI protocol methods (`workflows/save` / `workflows/forRun`) added in the same batch do not go through the model tool surface.
Do not change any tool declarations.

2026-09-28 CreateWorkflow phase streams: display `causalityGraph` added optional
`phaseStreams` (`{from, to}[]`, ≤ 128), the bounds layer takes the two ends of the `data` edge in the stage quotient of the causal graph as mutual
Those of `alongside` (future phases strung together by channels) are obtained, and `phases` / `phaseEdges` / `exits`
Advance together and retreat together. Only the display projection is changed: tool input parameters, provider visible schema, model visible results, permissions, execution and budget remain unchanged literally.
Three strict schemas (contracts, protocol v3, v4 display) are synchronized; GUIs earlier than 2026-09-21 read new keys and still read the whole frame
If it fails, only the picture of this card will be lost. For the contract, see the root directory `docs/dynamic-workflow/presentation.md` "Streams".

## Feishu topics automatically terminate ownership

The activeWorks running the projection optionally carries the sourceCommandId, taken from the normalized input fact of the same TurnStarted,
It is not up to the App to infer message order. This field and foregroundExecutionId are jointly associated with the original input of automatic stop.
Preserved by existing snapshot/delta schema and replay; old events lacking attribution continue to be compatible. Do not change tools
Permissions, model inputs, execution schedules, or continuous/replayable boundaries. Test and verify new round of ownership and schema
Round trip, subsequently validating the app's break flag.

## Tool result closing integrity (2026-09-24)

After the entire batch of tools has a real `ToolExecutionResult`, the CLI first writes the canonical and
Turn request history, and then execute asynchronous completion such as usage, media, ToolPart, checkpoint, etc.
If the storage fails, the original exception will still be thrown and the current round will end, but the current session history with only tool calls must not be left, and the executed tool must not be re-run.
Stop continues the process of canceling an unfinished tool; media saves of successful results no longer use this turn's cancellation signal.
Only successfully persisted results can be published along the existing path `tool_result_committed` and recovery anchor.
The database lock, protocol or database structure is not modified, and the write queue is not added; the unpersisted results after the process exits continue to use the existing ones.
interrupted cold recovery, original output is not guaranteed. Desktop continuous and mobile replayable retain existing delivery boundaries.
See [streaming recovery](../model/streaming-tool-execution-and-recovery.md#streaming-tool-execution-and-recovery) for the complete sequence.
Regression covers picture Stop, real SQLite locks, batch save failures mid-batch, media and usage failures, cold recovery and checkpoint cancellation.

## Purpose

Changing a tool is not just about changing a handler or schema. Tool is the core boundary of NL->Code. Any addition, deletion, renaming, field adjustment, execution semantic adjustment, permission change, output change, provider-native, backend or UI display change must be checked along the same end-to-end link.

This spec is the entry list before changing the tool. Specific tool capabilities and fields are still written in independent specs in the same directory, such as `01-read.md`, `04-bash.md`, and `13-websearch.md`. If there is a conflict between the two, update this spec or the specific tool spec first, and then change the code.

## When must you read this article?

The following are considered tool changes:

- Add, delete, and rename tools.
- Modify tool input/output schema, default values, field compatibility, strictness or error codes.
- Modify whether the tool is read-only, destructive, concurrency safe, sideEffectScope, approval requirements or permission matching source.
- Modify tool handler, adapter I/O, timeout, cancellation, retry, result budget, artifact or model visible results.
- Modify tool presentation in system prompt, model request tools, or provider adapter.
- Modify provider-native/server-side tool mapping, such as WebSearch.
- Modify any tool-related projections in TUI, PixCode app-server, debug, session replay, compact, resume, and rewind.
- Modify dynamic or indirect tool access such as MCP, plugin, subagent, background task, etc.

Skill tool's telemetry increment follows independent specifications
[Skill `agent_step` telemetry](../../../../../docs/monitoring/skill-agent-step-telemetry.md)：
resolved skill metadata can only be used as telemetry-only fields along session events, V4 fact, and existing
`agent_step` closes the link propagation; it is not allowed to add a new skill description step, and it is not allowed to write the SKILL.md text
High frequency buried point. Non-`Skill` tool steps must not inherit `skill_*` fields.

### Todo103 G13: Background Subagent statistics reconnection

Only extend existing tool images and telemetry facts without text: mark background sources, distinguish sub-tools and sub-Agent summaries,
and the resulting composition of recording the actual consumption of the main wheel. does not change the Agent's parameters, permissions, scheduling, cancellation, or output,
The second task state is not established; the explicit model continues to use Todo99's public valid selection parsing, and the implicit subtask inherits the parent execution.
The model identity still takes the flat providerId/modelId of the current request, and the old ModelRef is not restored.
For execution specifications and test boundaries, see the root directory `docs/monitoring/agent-step-model-token-attribution.md`;
The live statistics of desktop continuous cannot be restored and reissued through mobile replayable.

## General principles

Offline prompt-trajectory conversion only affects debug artifacts: missing response summaries from adjacent real request completions
thinking, and identify the user block appended at the end. Defaults to retaining real history rewritten segments; explicit
`--ignore-tool-search-changes` Ignore ToolSearch references, placeholder text, catalog announcements, and
The corresponding `Tool loaded.` prompt after successfully quoting the result batch, ordinary text with the same name is still involved in the comparison;
Directory announcement recognition covers the current Native/Local copy and retains compatibility with old log formats.
The output still retains the last real request and annotates the synthetic mode. Does not change production tool descriptors, execution, cache, permissions, or
UI link; see [Model-IO trajectory](../../../plan/trajectory/model-io-to-anthropic-trajectory-tool.md) for contract.

CR-01 (source prompt packaging): The text output by SendMessage, RespondToCoordinator and background tasks is only in
Provider user reminder wrapper reuses source sanitizer and nested `system-reminder` tags.
The canonical payload, tool input/output, permission approval, and master and sub-Agent identities remain unchanged; the legal MCS remains original.
Formal master-sub-Agent dual-capability tracks need to carry tag injection payloads to verify that downgrade, compact, and cold recovery still use the same packaging boundary.

New round of background task notification (2026-09-12): shared provider projection pair `task_notification` reuses the above packaging boundary,
Add `<system-reminder>` for full prefix and body: each notification in the batch is a block of text, each wrapped once. Agent/Bash/Workflow raw results, notification batch processing,
Master and child tool permissions, persistence and UI visibility unchanged; BG25/BG36 validate user wrapper in MCS and non-MCS requests.

Send immediately during running: After preempting Core foreground execution, input as a normal user message to start a new turn without `user_steer`, and will not be merged into the issued tool_result; tool cancellation, result pairing, approval, queue promotion and execution round boundaries remain unchanged. For specific boundaries, see [turn steering](../loop/turn-steering.md#turn-steering).

### Browser Use of dynamic workflow subagent

2026-09-30: `mcp__node_repl__js` of the dwf subagent can drive the built-in browser. The tool definition, schema, permissions and node_repl MCP process remain unchanged; what changes is the installation of the host-side browser port: the actor runtime gets the child port derived from the parent session port through `BrowserControlPort.forChildSession`, the protocol broker parses the workspace / clientMode of the child session to the parent session according to registration, and the `sessionId` issued is still the child session's own (desktop tab ownership); when running dispose `closeSession({ closeTabs: true })` closes all tabs of the subagent and deregisters them. The protocol broker's connection memory and sub-session registration are shared by server context (the process-level node_repl instance and each app's instance are originally stored separately, so the life cycle never reaches the desktop). The skill port of the subagent is supplemented by the plug-in skill root (`control-browser`), excluding the bundled `dynamic-workflows`. The core `Agent` subagent was still blocked by the node_repl broker with `runtimeScope: "subagent"` (released on 2026-10-09, see the next section), and the legacy `Workflow` child did not give a port. For the contract, see `packages/dynamic-workflow/docs/execution-engine.md` "Subagent sessions" and the root directory `docs/pixcode-protocol-model-backed-control-requests.md` Contract 4.

### Browser Use of Agent subagent

2026-10-09: Remove the restriction that "subagent cannot use Browser Use". The tool definition, schema, permissions and node_repl MCP process remain unchanged; the browser bridge and bootstrap node_repl broker of node-repl-host are no longer rejected by `runtime_scope: "subagent"` (the error `Browser is not available in subagent` is deleted), and node-repl-host is subsequently upgraded to 0.6.1 (package, manifest, official seed definition, SEA list, serverInfo version synchronization). The core `Agent` child agent is derived from the parent runtime with `forChildSession({ childSessionId, parentSessionId, tabOwner: "parent" })`: the protocol broker replaces the `sessionId` requested by the child session with the parent session and delivers it (the desktop uses it to determine tab ownership and panel expansion). The child agent shares the tab with the current conversation, and the child port turnEnded / closeSession It is not sent to the desktop. When the subagent ends, it only deregisters and does not close the tab; the dwf subagent keeps the default `tabOwner: "child"`. Computer Use subagent limits remain unchanged. The contract can be found in the root directory `docs/browser-use/2026-07-16-subagent-browser-unavailable-spec.md`.

### Guarded Single confirmation of dangerous commands

2026-10-19: When the quota is stopped (`stopped(provider)`, kind `quota`) with reset time, the host will automatically resume running (bootstrap `dynamic-workflow-quota-resume.ts`, see execution-engine.md "Resuming after a quota reset"); the reset time is read from the original text of the provider when Retry-After is absent. The description and final notification of `ResumeWorkflowRun` were changed to "Do not resume before resetting". The tool schema and protocol will not be changed. Regression: original text analysis of adapters, bootstrap automatic continuation module and run service integration use case, core final state notification.

2026-10-19: The new value `run` (`{ id, resumedFrom? }`, included in both facades) of the dynamic workflow facade is the same identifier level lowering and sandbox injection as `args` (the `run` field of the spawn payload, which is suspended after freezing `__host.run`); when resuming, launch passes the lineage pointer in the journal to the harness, and the script reads the same value in the two generations. No changes to tool schema, protocol, and UI; SKILL §16.2 tag block synchronized with `FACADE_DTS`. Regression: `facade-dts.test.ts` downgrade, `run-identity.test.ts` sandbox, run service amend → cancel → resume use case.

2026-10-19: `resolveInput` of `EvalWorkflowSnippet` backfills `script` (equal to normalized `code`) for both inline and `path` sources. PreToolUse hook, project permission rules and the other three workflow tools read the same field name. Add `script` to the runtime schema, but do not list it in the model JSON schema (same attitude as `CreateWorkflow.script_line_offset`); `code` is reserved for UI and existing hooks. Regression: normalization and executor-level hook use cases for `eval-workflow-snippet-tool.test.ts`.

2026-10-21: The tool surface of the child runtime minus the run introspection two-piece set `ListWorkflowRuns` / `GetWorkflowRun`, the scope is the subagent of the workflow child, nested workflow child and the main agent `Agent` tool (`resolveRuntimeDisallowedTools` takes effect according to taskType). Root cause: These two tools are read through the dwf run port. The port is only in the top-level runtime of the app. The child runtime cannot hold it according to the invariant (`bootstrap/src/app/dynamic-workflow-run-progress-sink.ts`), so only `workflow_introspection_unavailable` is reported in the child runtime (Online 10-20: workflow child called 155 times, all failed). The tool surface of the main session, the schema, permissions, and protocols of both tools remain unchanged; ListSavedWorkflows remain. See the "workflow child sessions" line in `docs/dynamic-workflow/launch.md` for the contract. Regression: `runtime-tool-allowlist.test.ts`.

2026-10-19: The tool surface of the dynamic workflow subagent has once again lost `AskUserQuestion`, which is consistent with the actor system prompting "there is no tool to ask people questions"; when the subagent requires human judgment, it is only handed over to the main agent through `escalate`. Permission mode inheritance and permission requests delivered through the parent session remain unchanged; the schema, protocol and UI do not change. Regression: `workflow-driver.test.ts` tool surface, `script-workflow-child-runtime.test.ts` call does not produce PermissionRequested.

2026-09-23 (continued): The dynamic workflow subagent is changed to inherit the full permission mode of the initiated session (build/edit/yolo/guarded/auto; plan is not brought in, the old value `plan` is recorded as build), `run-launched.subagentPermissionMode` is remembered as any mode, absent or unknown value still press YOLO; and `AskUserQuestion` is returned to the subagent - it is gone PermissionRequested, the confirmation window has been delivered by the same parent session image. EnterPlanMode/ExitPlanMode is still removed. See `docs/dynamic-workflow/launch.md` "Permissions inside a run".

2026-09-23: Dynamic workflow subagents inherit Guarded. When initiating a session in guarded mode during run creation, `run-launched` records `subagentPermissionMode: "guarded"`, and actor runtime executes with guarded mode (resume reads back from events, ignoring session mode at that moment); dangerous operations hit executor → parent runtime derived broker (`createChildClientPorts`) → user-once, origin is subagent, `description` is `<persona name> (<siteId>@<ordinal>)`, and permission modal badge names accordingly. Confirmation modal generates projections only from parent session, so actor's PermissionRequested/Resolved/Denied mirrors to parent session via `notifyExternalChildSessionEvent({ interactionOrigin })` (notify only without append, mirroring interactions without mirroring tool activity). Matcher, approval core, protocol schema remain unchanged; legacy `/workflow` subagents remain YOLO. See `docs/dynamic-workflow/launch.md` "Permissions inside a run".

2026-09-18: When the refspec of git push contains glob, the force push is still recognized according to the known `+` prefix, and the evidence is not lost due to the whole word dynamic; dry-run, option values, and warehouse operand boundaries are retained, and the parser, approval, protocol, or UI are not changed. Regression coverage for POSIX/Git Bash/CMD identification and Guarded approval/deny, YOLO checks for controlled executors.

2026-09-17 review Fix (identification layer, approval/protocol/UI does not change): option scanning is changed to two-dimensional declaration `ordering × unknown`——wrapper and Git pre-parameter `stop-at-operand + abort`, rm/rsync/Git subcommand `interspersed + continue`, unknown options no longer erase the identified recursive+force / `--delete` / `--force` Evidence, the caller converges according to "hits take precedence over unsupported"; the option table only adds the Git pre-parameters (`-c`, `-p`, `--exec-path`, etc., required under the abort policy), and the other tables remain unchanged. CMD tail redirect targets (`2>nul`, `> out.txt`) are no longer misjudged as missing targets. Bash capability matches readonly according to POSIX grammar when `bashShellSelection` is missing, and no longer silently falls back to YOLO. The subtask broker explicitly forwards `registered`; Hook rewrites and reuses the `preparedContext` of the first decision. Contract details are in the root directory Guarded spec §Unknown options, tail redirects, and missing shell options.

The CMD redirection target does not participate in REM annotation recognition to avoid `>rem git reset --hard`. It only corrects the parser word role judgment and reuses the existing matcher → PermissionService → executor link without changing the approval, protocol or UI. Regression coverage for filename/real comments, Guarded approval/rejection, and YOLO control.

2026-09-15 Closing: Guarded replaces Edit in the mode menu, the old edit protocol/configuration/policy is retained, and the YOLO and full-auto/full_auto aliases remain unchanged. Approval refactoring must retain the original evaluated(debug), denied(warn), resolved(info), hook_race_forfeited(warn) logs and trace/tool/request related fields; only use the original bounded structure summary for input, and do not add text or high-frequency logs. This restore does not modify the request lifecycle, provider tool result, desktop continuous, or mobile replayable boundaries.

2026-09-15 matcher review Fixed: Shell AST does not assume program argv semantics; option scan explicitly declares stop strategy, rm recursive + force is no longer exempted by help/version. Core's isolated native command oracle and Desktop's rejection closed loop are accepted separately; along the existing ToolEntry → PermissionService → executor/broker → provider result, the protocol, state ownership and desktop continuous / mobile replayable routing will not be changed. The nine-rule exemption contract is in the root directory Guarded spec.

guarded is an independent permission mode. Only this mode adds a single user confirmation to clearly dangerous Bash commands. The original mode remains unchanged. Explicit approvalMode=user-once runs through broker/event/projection; use new requestId when Hook input modification still needs to be confirmed after re-judgment, approval and execution reuse mode/input/cwd snapshot. The shell selection is fixed by the existing session shell owner, and the matcher and handler reuse the same selection. There is no increase in per-call clone/freeze, and it is not assumed that Git Bash/CMD can be switched during operation. Normal/Explore subagent inherits guarding; workflow/script child remains YOLO, but must not lower guarded parent task mode. The directory, failure semantics and tests can be found in the root directory docs/dangerous-command-approval-v1-plan.md.

Although the answer returned by the broker to the `userInteraction` request is passed through `modifiedInput`, it only completes this question and answer and does not re-judge the authority; the purpose comes from the original permission decision, and the response source comes from the responder race. Hook rewriting will still be re-judged, the answer will still be verified using the original schema/handler, and no UI or transport layer status will be added.

Unify the executor request life cycle, do not build another approval pipeline for user-once, and do not recursively rerun Hooks. Rewrite and unify normalize/schema; withdraw the additional ToolEntry.validateInput recheck introduced by the refactoring. The tool semantic pre-check is still only executed before the first model input and PreToolUse, and the handler's own verification remains unchanged. The modified permission judgment of Hook is maintained, the old ID is closed first, and a new ID is created if necessary for new input. 2026-09-15 User confirmation: Guarded’s trusted broker allow/modify + modifiedInput indicates that the final input has been approved. It will be executed directly after verification and freezing, without additional re-judgment/approval application; the source only takes responder race, and self-reported payloads are not accepted. The scope of the original mode is not expanded, and illegal input, cancellation, and user-once persistence responses are still rejected. Registration is published before interaction, and the final state is only once; cancellation/timeout/error retain structured types. Guarded automated unmanned online reservation for approval, CLI restart along the existing hydrate interrupt; strict mode does not execute firstInput when the submission fails. After the modification, the protocol integration verification is only executed once and the final request is in one state; Desktop returns to Hook replacement and the original approval path, without adding an input edit control or a second pending.

1. Write the spec first and then implement it. The spec specifies at least capabilities, inputs, outputs, permissions, side effects, failure paths, result budgets, events, UI/PixCode app-server projections, test coverage, and migration strategies.
2. Complete the contract first and then implement it. Data that crosses LLM, provider, tool executor, session store, PixCode app-server, MCP, or plugin boundaries must have a runtime schema or a verifiable JSON Schema.
3. External I/O only goes through adapter/port. The core/tool ​​handler does not make direct calls to `fs`, `fetch`, `http`, `child_process`, `process.env`, the system clipboard or the database.
4. Permissions, scheduling and approval read tool statements and do not rely on temporary guessing of the call point.
5. Large results do not directly feed back the model context, and must go through `resultBudget`, summary, preview or artifact/storage.
6. All tool calls must propagate `traceId`, and continue to bring `sessionId`, `turnId`, `toolCallId`, `spanId` / `parentSpanId`.
7. After modifying the tool, there must be tests to prove that the new contract takes effect and cover the critical failure path.
8. WebFetch does not perform external domain safety service pre-verification. Network Security Boundary by URL
   runtime schema, user/project permission rules, unified `HttpClientPort`, safe redirect
   Policy, proxy/certificate configuration and audit events are shared; tool handlers should not rely on third parties before target requests
   The domain_info service determines whether fetch is allowed.

### Capability conditional tool shape

When the tool field is only open to some model capabilities, the actual verification of the provider-visible contract and the executor must come from the same current turn capability snapshot:

```text
current turn model capability
          |
          +--> provider tool descriptor / JSON Schema
          |
          +--> executor resolved ToolEntry / JSON Schema
          |
          +--> handler capability branch / timeout budget
```

- It is forbidden to only modify the descriptor returned by `getTools()` and let the executor continue to use the static schema in the registry; this will cause a fault that "the model can be generated but must be rejected at runtime".
- `false` / `undefined` capability values ​​must not be rolled back to the old session model; snapshot semantics must be maintained especially when the synchronization subagent borrows the turn private model.
- Dynamic schema parsing can only change the provider/validation contract and may not copy handlers, permissions, hooks, traces, or result serialization lifecycles.
- Read PDF is the current instance: when `supportsPdf=true`, `description` and `pages` appear at the same time; otherwise, the original Read shape is retained. The `pages` branch also needs to check `supportsImages` independently, because native PDF and page images are two capabilities.
- The runtime, subagent, project-memory agent, and workflow child must inherit the same external I/O port; there must not be an execution environment that exposes fields but lacks an adapter.
- `submit_result` is the second instance (2026-09-13): the dynamic workflow sub-agent gets **different** according to the compile-time submit profile
  `inputSchema`——`mono` The tool declaration for the subagent is `{ result: <Should ask of schema> }`,`generic` The subagent is still
  Any JSON. Both share the same handler, the same `workflow.submitResult` permission and the same `stopTurnOnSuccess`;
  The engine side verification pair is consistent with both. `strict: true` on the contract is just a **qualification** statement, the adapter determines according to provider/model
  Whether it is really issued and the constraints that cannot be expressed by the strict subset are folded into description instead of discarded
  (`packages/dynamic-workflow/docs/execution-engine.md` § Typed `submit_result`).
- Structured media results must be verified through real provider projection and cold recovery links. Tests that directly call handler/adapter cannot be used to replace end-to-end evidence.

### Windows CUA development runtime access (confirmed)

The only new addition to the Windows local source development environment is the Host backend's support for Windows Computer Use Helper.
admission/execution route. It explicitly checks for `PIXCODE_CUA_DEV_ROOT` on `win32`
package, Helper entry and native addon, and use `process.execPath` to add
`ELECTRON_RUN_AS_NODE=1` starts Helper; broker token must not be injected at this stage.

The names, input/output schemas, side effect annotations, permissions and
The semantics of delivery-state remain unchanged: no new, deleted or renamed tool, no change to provider-visible
surface, does not change session events, replay, compact, resume or UI/PixCode app-server projection.
Non-Windows, remote, invalid development root directories or missing products will all fail closed and cannot be rolled back to
macOS Helper. Tests need to cover platform gates, stable failure reasons, asynchronous file system checks and minimal diagnostics.

Explicitly disabled tools must fail closed. Session-level `toolDenylist` (PixCode Protocol
`session/create`) not only executes permission rules, but also must
Remove corresponding tools from provider-visible built-in tools and MCP tool registration. Tests need to cover both
The model visibility tool surface and execution permission path avoid the false security state of "disabled but the model can still be seen/called".
CLI's `--disallowed-tools` / `--disallowedTools` through this runtime
`toolDisallowlist` removes the entire tool from the visible and executable toolset without overwriting the permission config.
`Bash(git *)` only filters by tool name `Bash` and does not provide command content matching; use `"Bash Edit"` for help
Examples of other tool names. CLI prompt entry is `-p, --prompt <text>`; unimplemented `--print`,
`--settings`, `--permission-mode`, `--max-turns`, `--allowed-tools`,
`--allow-main-worktree-yolo` must not be exposed as an available capability. For complete semantics see
[CLI tool visibility Denylist](./18-cli-tool-visibility-denylist.md).
PixCode Protocol `session/create` also belongs to the same link: App or evaluation harness if needed
Session-level tool surface constraints should be passed in through protocol parameters `toolAllowlist` / `toolDenylist`,
And synchronously projected to `runtimeConfig.toolAllowlist`/ when creating runtime
`runtimeConfig.toolDenylist`. Don't rely on prompt text asking the model to "not use certain tools",
Because the provider-visible tool surface is the actual callable boundary.

Structured-media tool-result projection is selected by `apiFormat` first.
Anthropic Messages and OpenAI Responses (`providerKind=openai`) keep structured
tool-result content. OpenAI Chat Completions (`apiFormat=openai-chat-completions`)
does not have a reliable structured-media tool-result channel through the AI SDK
chat converter: `tool-result` content is serialized into provider-visible text.
When `apiFormat` is absent, only the known Chat-compatible provider kinds
(`openai-compatible`, `gateway`) use that fallback; `providerKind=openai` remains
the Responses path. Chat provider adapters must therefore keep the actual tool
result as short text and, when the target model supports the media type, append
supported media as a synthetic user content message after the contiguous
tool-result block. This preserves assistant tool-call / tool-result ordering
while preventing base64 media from being tokenized as plain text.

MCP dynamic tool also requires additional confirmation:

- Tool advertisement and live execution permissions must be separated. Trusted official HTTP MCP's `server/discover`,
  `initialize`, notification, `ping`, `tools/list`, GET probe and `tools/call` must be obtained and injected on a per-request basis
  Current identity header; the server still only performs execution authorization in `tools/call`, catalog, connected status, cached descriptor
  or historical success shall not serve as executive authorization. Trusted official stdio MCP must also be in `server/discover`, `initialize`,
  `params._meta["com.pixcode/official-mcp-auth"]` of notification, `ping`, `tools/list` and `tools/call`
  Inject the current identity payload and disable putting credentials into the process env. If there is no identity or rights during the calling period, a structured tool error should be returned.
  You may not reversely set the server to failed or remove advertised tools. Normal HTTP/stdio MCP must not obtain official credentials channel.
- Server-level execution policies, such as `timeoutMs`, must be preserved when registering. Long-tasking MCP servers must not be truncated by hard-coded short timeouts in the core bridge; the bridge should project the timeouts on the descriptor to `ToolEntry.metadata.timeoutMs`, `timeout.defaultMs` and the actual `McpPort.callTool` options.
- The `timeoutMs` of an MCP tool call is the end-to-end caller budget, which must cover waiting for existing connections, the first
  `tools/call`, shared OAuth recovery, Phase 1 reconnect and at most one safe retry. At each stage, only the remaining budget can be consumed.
  Disables reacquisition of a full timeout upon reconnection or retry.
- MCP OAuth authorization/reconnection is a shared recovery task held by the adapter and is not owned by any tool caller. caller's
  timeout or AbortSignal can only end the current waiter, but cannot close the callback listener or release the shared authorization lease.
  Or cancel the recovery being reused by other callers; only explicit disconnect, adapter/session shutdown or connection
  Generation replacement can cancel shared recovery.
- MCP Connection and authorization status must be present in all success, failure, cancellation and external I/O The abnormal path converges to
  `connected`, `failed` or `disconnected`. `record.connecting` must not be used with rejected Promise
  `status: connecting` remains in the record; if a single server OAuth orchestration fails, it must first converge its own status and cannot allow batch
  The server snapshot was completely interrupted due to a naked exception.
- The version probe of an explicit modern protocol pin is the only negotiation path and must inherit the server's full connection `timeoutMs`; only `auto` mode that allows legacy fallback can use bounded short probes. The pin probe timeout must not be disguised as a legacy server or silent drop tool.
- The call timeout implemented by the MCP server must be consistent with the `tools/list` description, input schema and specific tool spec; when modifying the default value, the same named constant should be used to drive execution and model copywriting, and contract testing should be used to prevent the two from drifting.
- The provider-visible description of the optional timeout field cannot just write the field type; it must give the decision rules for the model to be executable, including when the value must be passed explicitly, how to reserve overhead for the expected execution time, and how the call should be split when the upper limit is exceeded.
- MCP server can declare namespaced `pixcode/errorPresentation: "message-only"` in result `_meta`, requiring the general bridge to directly project content when `isError: true`, without adding an additional `MCP tool returned an error:` package. This ability only controls the visible text of the model and must not be regarded as the failure state itself; the fact of failure is still subject to the standard MCP `isError`. The production side of `node_repl` must not declare `message-only`: it directly writes the desensitized structured `run.error.message` into content, and lets the general bridge project a stable `MCP tool returned an error:` prefix for analysis links that do not read private `_meta` to distinguish success and failure. Error results must not be mixed with error types, `at ...` stack frames, or the REPL log before the failure. Generic bridge disables branching by `serverName` or parsing specific error bodies. This adjustment does not modify `ToolResultPayload`, session events, persistence, UI or desktop continuous / web remote replayable links. The development desktop agent build must simultaneously rebuild the `@pixcode/browser-use-plugin` runtime to ensure that the plug-in cache hash can sense such production-side changes.
- Standard media results should not be unconditionally downgraded to text placeholders. The `image` block should enter the provider-neutral `ModelMessageContent` to make the screenshot/visual inspection class MCP capability consistent with the built-in `Read` image path; unsupported media will return a short placeholder and be subject to the result budget.
- Official CUA's final raster is part of the coordinate input, not ordinary optimizable media. Only the official `pixcode-cua` descriptor verified by the Host authority can enable this path; each image must be adjacent to the exact form of `image_ref {frame_id,width,height,actionable}`, and the bridge must verify canonical base64, PNG/JPEG file headers, MIME, actual size, 200 KiB limit and single result `frame_id` uniqueness, and keep bytes and block order unchanged. The `PostToolUse` hook text is an attachment after this batch of tool results. It does not enter protected results and cannot replace or rearrange media pairs. When any verification fails, all CUA image/image_refs in the result must be atomically removed and an error returned. It is prohibited to leave only references, only pictures, or return artifacts/text placeholders. Third-party MCPs with the same name still use the common result budget and cannot be exempted.
- official CUA structured results are represented within the Host only by `modelContentProtection=official_cua_frame_v1`; do not add or restore parallel preserve booleans. `returnedBytes` is the only aggregate of text and real media payload. Hook text does not enter the tool result and is not counted in it; the second `mediaBytes` mirror state cannot be relied on.
- The CUA SDK in shared `node_repl` must not resubmit the producer's legacy MCP text envelope to the model as it is. Successful plain text action/metadata results are only normalized to SDK fields in the Worker; if app-display `_meta` or action-state needs to be passed to the Host, the structured sink must use the sideband projection of empty `content`. Only erroneous or protected image/`image_ref` results can carry model-visible `content`. In this way, `nodeRepl.write(state.text)` at the end of the same cell is the only AX text source and will not overlap with action receipts or `content`/`text`/`message` images.
- official CUA plugin-host only verifies the true authority facts before restoring the broker token: bundled official plugin id, captured authority/token and socket that is exactly equal to the captured value. `--permission-mode product` / `--backend broker` has never participated in the producer's runtime decision-making and must not be injected or used as a security credential; when injecting into the canonical socket, the old label before the `--` terminator must be cleared. Mixed version configurations cannot continue to pass pseudo-security status to the producer. Any real credentials that are missing or drifting must still fail closed before importing.
- The target application icon of official CUA must not rely on the model to repeatedly output `bundle_id`, nor must it be used by Renderer /
  Desktop main Check back by PID. Producer must be based on session in unified tool invocation
  `state_id`, frame registry `frame_id`, Helper `application_info` or capture result parsing
  Authoritative identity and only expose the locator via namespaced result `_meta` output. Core only in official
  authority gate and then project it to versioned tool-result display; live, persisted, desktop
  continuous and web-remote replayable must consume the same field, and the UI is prohibited from reversely parsing ordinary result text.
  See the specific contract
  [CUA Target App Display Metadata Spec](../../../../../docs/cua/2026-08-19-cua-target-app-display-metadata-spec.md).

Plug-ins compatible with dynamic tools require additional confirmation:

- Claude/PixCode plugin is only accessible via existing skill, custom command and MCP projections
  runtime; core does not directly read the plug-in manifest or plug-in directory.
- Plug-in MCP server variable expansion, server name normalization, timeout, trust gate and
  The permission statement must be completed before MCP tool registration to avoid provider-visible tool
  Name and actual server configuration drift.
- The `plugins.options` of the warehouse configuration cannot enter variable expansion: ordinary options such as the interpreter path can also control execution.
  The Workspace options saved in the settings page are only read from the Host user's private files; startup and dynamic reloading share hierarchical rules.
  Execution parameters are recalculated after private files are saved, cleared, or damaged, and old warehouse values ​​cannot be automatically trusted.
- The MCP tool surface of the official built-in plugin is composed of each plugin's own MCP server schema
  Declarations, such as `ios-simulator` and `android-emulator`. When adding an official plugin,
  `.pixcode-plugin/plugin.json`, cache seed, SEA asset manifest, skill/command
  Copywriting and bootstrap/plugin tests must be updated together to ensure that the model sees
  The name of `mcp__<normalized-server>__<tool>` is consistent with the actually started server in the cache.
- The target class tool of the official Android plugin must cover both the USB real machine and the emulator.
  `serial` indicates that the Android target is connected and should not be treated as an emulator-only field;
  When the target class tool does not have `serial`, ready target can be selected, and only when there is no ready
  The GUI emulator is fully started only when the target is selected; `android_start_emulator` is only responsible for starting new
  GUI emulator is not responsible for reusing existing targets; when reusing existing real machines or emulators, subsequent
  The target class tool should be passed directly to the known `serial`.
- The execution chain of Android plugin 0.1.1 is MCP tool → SDK priority / absolute PATH search →
  Real path verification outside the project → Absolute path execution, no calling `where/which`, no naked running of Java or
  Windows `cmd.exe`. Explicitly building the Gradle wrapper for still executable projects; tool schema, permissions,
  App projection and iOS plugins remain unchanged. Bootstrap update failure must not fall back to a vulnerable version.
  See [Plugin Compatibility](../plugin-compat.md#claude-plugin-compatibility) for complete boundary and regression scenarios.
- Bash only rejects workspace-controlled direct adb:handler-aware command locations → ExecutionPort asynchronous parsing
  SDK/PATH or explicit path and verify literal/real path → handler is fixed to verified absolute path → original execution flow.
  Frontend and backend and automatic approval share this check and return `workspace-adb-blocked`; legal SDK adb does not rely on MCP.
  CMD `@`/`call` continues to recognize existing wrappers. Ordinary builds, scripts and parameters are not rewritten, and indirect calls are still outside this boundary.
  Android 0.1.3 updates caching guidelines and removes "MCP must be used"; iOS remains unchanged.
  See [Bash spec](04-bash.md#bash-tool) for details.

## Big content disclosure requirements

Large content tools need to first limit the results in their own semantic layer, and then use the executor's `resultBudget` as the final insurance.

- When the formatter has limited the length of an output by itself, the tool can declare `isModelContentBounded(output)`; the output that returns `true` will no longer be placed or truncated according to `resultBudget`. Only used for text with a certain upper limit, such as head and tail truncation of Bash failure results; executor is not judged by tool name.
- `Read` text default rules: When `limit` is not explicitly passed, if the total file size exceeds `256KB`, a stable error will be returned and prompted to use `offset` / `limit`; when `limit` is explicitly passed, the real line interval of the complete file must be read, instead of truncating the header first and then slicing.
- When a user-submitted text attachment enters the model context through a synthesized `Read` call/result, the reminder body generated by the same attachment is connected using single line breaks, and different attachments still use double line breaks; when the default `2000` line limit is exceeded, the model visible prompt must specify "first 2000 lines" and prompt to continue reading the file as needed.
- The text selected in `Read` also needs to be verified by the `25_000` token output budget; when it exceeds, a stable error will be returned, allowing the model to reduce the `offset` / `limit` range.
- `offset` of `Read` is the visible line number semantics of the model, `0` and `1` both mean starting from line 1; the adapter internally uses zero base line offset to avoid cross-layer ambiguity.
- `Read` images go through the multi-stage media protection link by default, and the longest side upper limit uses `2000px`: first determine the empty file, format and size according to the real image bytes and magic bytes, and then complete the 5MB base64 API upper limit, 3.75MB raw target, 2000px size upper limit and optional token budget compression in `ImageProcessorPort`. Image results must only be fed back into the model using the provider-neutral media block. Size description text must not be attached, and base64 must not be fed back into the model as ordinary text. The original size, display size, and coordinate ratio are retained in the structured output for use by the UI, debugging, and subsequent internal capabilities.
- Images, PDFs, other binaries and videos share the `40MiB` aggregate budget in the final provider request projection,
  Measured uniformly in bytes of the complete data URL; the `30MiB` raw file limit for a single video is still verified by the input/Read layer.
  The budget only modifies the requested copy; it cannot delete session transcripts, tool results, or artifacts, nor can it be modified by
  A single tool adds exclusive immunity. The 5MB API limit for a single image and the aggregate budget are two independent boundaries.
- `Read` video only supports registered formats, and the default input limit is `30MiB`; no transcoding, no compression, and the provider-neutral video block is used to feed back the model after reading. A stable error is returned if the limit is exceeded, model-I/O must not log full base64.
- Tools such as `Bash`, `WebFetch`, etc. that may naturally produce large output should return summary, tail/head preview or artifact references; full stdout, HTML, JSON, binary or base64 cannot be directly inserted back into the model context.
- The provider-neutral tool result message must carry `isError` semantics and be mapped by the adapter to an error result form that the provider can understand, such as AI SDK `error-text` / Anthropic `is_error`; do not just mix `{ "error": ... }` into the text content to express failure.
- `js` model visible errors can only be serialized once `name + message`; if the stack is retained, only stack frames will be appended and not again
  Output the same `name + message` in the first line of the stack. Browser errors should have bounded recovery under the original stable error code
  Note, you cannot ask the model to parse repeated text or rely on error strings to determine structured status.
- Compact/runtime can perform provider-visible microcompact projection on old historical tool results before requesting, but can only replace the visible content of the model with stable placeholders or artifact references; it must not delete the original tool part, session transcript, artifact, checkpoint, or destroy the pairing of assistant tool call and tool result. The projection must have structured events, traceId, pre/post token estimate and test coverage. When resuming, the microcompact event must not be mistaken for the full compact boundary.
- Default rules for `Bash` model visible results: return stdout/stderr text, necessary interrupt flags, stale read prompts and artifact previews, and do not JSONize structured `BashOutput` fields such as `status`, `exitCode`, bytes, path, etc. to the model; these fields are only used by structured output, events, UI/PixCode app-server and debug. Bash's `is_error` is determined by command semantics (`isToolOutputError`): non-zero exits, timeouts, and cancellations are not counted as errors, and exits of 1 from grep, rg, etc. are not counted; exit codes are still exposed through text output and structured `status`.
- `Edit` / `Write` Visible content of the successful result model remains short of confirmation; full content, diffs and patches can only go into structured outputs, events, UI projections or artifacts.
- When adding large content capabilities, you must write clearly in the specific tool spec: the upper limit of the original size, the upper limit of model visibility, whether to report an error or truncate, artifact strategy, error code, UI/PixCode app-server projection and test cases.

## File Mutation Tool alignment requirements

`Read`, `Write`, and `Edit` are the same controlled file change link and should not be treated as independent thin handler modifications. Any behavior change that affects one of the three must be checked simultaneously:

- Model visible tool description: Whether to clearly express the read-before-write constraints of `Read -> Edit/Write`, `old_string` matching rules, line number prefix stripping, indentation fidelity, uniqueness, `replace_all` semantics, prioritizing editing of existing files, and boundaries where emojis are only added according to explicit user requirements.
- Edit compatible link: When the visible line number format of the `Read` model is changed, the line number prefix compatibility, model prompts, history log playback, test snapshots and error prompts of `Edit` must be checked simultaneously; you cannot change only one end.
- Manual patch link: Structured file mutation tools such as `ApplyPatch` must share edit permissions, diff projection, failure-free side-effect semantics and `FileSystemPort` I/O boundaries with `Edit` / `Write`.
- Runtime status: whether `Read` records the complete read cache, whether `Edit` / `Write` consumes the read cache, mtime/revision and partial read status.
- File fidelity: whether `Edit` maintains the original encoding and original newline style, whether `Write` writes the complete content, and all file I/O passes through `FileSystemPort`.
- File content contract: The text content returned to the core by `FileSystemPort.readTextFile` should be the Unicode logical content after LF normalization, and expose the original `encoding` and `lineEndings` through metadata; `Edit` / `Write` / `ApplyPatch` must pass these metadata back to the adapter when fidelity writeback is required, instead of directly contacting the underlying bytes in the handler.
- Text encoding boundary: The filesystem adapter is responsible for the detection, decoding and writeback of BOM, UTF-8, UTF-16LE and common Chinese legacy encodings (GB2312 / GBK / GB18030). The model-visible tool description only expresses "just copy the logical text of Read" and does not require the model to guess or pass in encoding parameters. New encoding capabilities must cover reading, range reading, editing, complete writing, structured patching, unencodable character failure, and binary misjudgment protection.
- Large text sampling boundary: `4096` The UTF-8 candidate at the end of the byte sample is supplemented by the number of missing bytes and then strictly verified; the unfinished state cannot directly confirm UTF-8, and illegal continued bytes enter the original legacy detection. The text continues to share the streaming decoder. Press [Read Text Large File Budget] (01-read.md#Text Large File Budget) to cover short reads, EOF, GB characters after the ASCII prefix, and attachment final provider requests; limited sampling is not considered a full file encoding guarantee.
- Error contracts: unread, partial read, stale file, match failure, multiple matches, notebook, permission denied and file too large must have stable error codes and cannot rely on English error text to judge the process.
- Model result serialization: only a short confirmation text is returned when the file change is successful; the full content, diff and patch are left for internal outputs, events, UI projections or artifacts.
- Read model visible serialization: The text reading result must use the dedicated `formatModelContent` to output cat-n style line number text, and must not fall back to JSON stringification, otherwise tabs, newlines, etc. will be escaped and pollute the subsequent `Edit.old_string` exact match.
- Path boundary policy: The current version is only responsible for parsing and normalizing relative paths into absolute paths based on session cwd, and does not hard-deny paths outside the workspace at the core `path-policy` layer; read-write approval, deny/ask rules, and adapter capability boundaries will subsequently converge to the filesystem permission adapter.
- Memory file exceptions must follow the same final permission boundary: project Memory and custom-agent Memory only apply to each
  Strictly lowercase `.md` within root and does not contain existing sensitive path segments. Write/Edit automatically authorizes and retains existing
  Explicit tool/path deny, project ask and hook ask. Do not use this to modify Read, change normal Bash permissions, or allow
  The child runtime inherits the Recall/Extraction/Dream state of Main.
- UI/PixCode app-server/Debug projection: diff preview, permission request, tool result, trace and log should consume structured output and do not reversely parse model visible text.
- TUI `Edit` file diff projection must keep audit information compact: lifecycle headers use action names plus file paths; paths are displayed as relative paths within the current workspace, and absolute paths are retained outside the workspace; `file_path` / `replace_all`, diff header lines and hunk headers in input fields are not repeated as default result lines; body diff consumes structured hunk, unified or split by terminal width, rendered internally by TUI. Syntax highlighting uses Shiki tokenization and then converted to OpenTUI `StyledText`. The language is inferred from the file path; when Shiki does not support it, fails to load, or exceeds the local budget, it must be downgraded to plain text diff, which cannot affect the tool result display.
- The current-session modified-file statistics in the TUI sidebar can only be consumed
  Safe diff summary in `tool_call_result.payload.result.display`; must not reverse parse the model to be visible
  tool result text, read git/file system or rely on specific handler internal structure.
- The diff display of the file mutation tool must also enter the persistent tool part metadata.
  live TUI/PixCode app-server can consume `tool_call_result.payload.result.display`, resume / session load
  The same bounded UI projection must be reconstructed from `part.data.state.metadata.display` and cannot rely on memory
  event replay, the short confirmation text visible in the model of `completed.output` cannot be reversely parsed. in old session
  Tool parts that lack metadata are displayed as legacy output, and historical diffs cannot be reliably restored without forging.
- Tool performance observation fields must enter structured output / result metadata, such as `perf`, and must not be visible in the model
  tool result text, and the UI must not be required to parse the text in reverse. Bash/Write/Edit's `perf` only allows the inclusion of
  Time taken, size, exit code, low cardinality classification and masked hash, does not include original command, file path, file content or diff content.
  permission wait occurs at the executor layer and should be merged into tool result perf by the executor instead of guessed by the handler.
- Runtime's `ToolExecutionTelemetry` uses nested `detail` determined by `kind`, V4
  `tool.lifecycle.performance` continues to use the existing flat allowlist. CLI fact normalizer must be mapped field by field, prohibited
  Directly spread/transmit `perf`, `detail.command` or `detail.filesystem`; for local diagnosis
  `command.hash` must not go into V4 fact. Failure of strict schema will discard the entire tool final state fact, so that the Renderer can only
  Turn terminal completely closes the tool step, thereby polluting the duration, status and failure attribution of `/event/report agent_step`.
  Regression tests must cover both the command/filesystem/patch mapping of the real Gateway and the supervisor in the real tool.
  The terminal immediately closes `agent_step` and then reports the exit timing of `message_completion`.

This link is currently progressing in stages: spec, model guidance and short result serialization will be added first; read cache, stale guard, match verification, file fidelity, permission security and diff UI will be added later.

## Browser automation tool alignment requirements

Although Browser use is driven by `js` REPL, its capability manifest, model document, backend life cycle and error text
Together they make up the model's visible tool contract. When modifying any of the layers, you must check simultaneously:

- The model visible identity of Node REPL must come from the real `node_repl` MCP server, and the tool name is only
  `mcp__node_repl__js`. It is the host entrance shared by Browser Use and Computer Use, not exclusive to browser:
  Each of the two plug-ins only carries skills, docs, client scripts and native dependencies root, and the host product consists of `node-repl-host`
  Provided by seed unit; core bare `js*` tool must no longer be used to disguise MCP boundaries.
- `js_reset` and `js_add_node_module_dir` were deleted entirely on 2026-09-18 (tool surface + handler + schema +
  moduleDirs execution chain) and may not be added back on the grounds of "compatibility". The measured call volume of both is 0.
  `js_reset` has been a no-op since the fresh-kernel transformation (every time `js` is a new kernel), but it occupies the tool definition in each round
  token, and because "never fail" will cause the weak model to fall into continuous repeated calls (work order ZCT-2100503886992535552: 155 times
  Continuous adjustment, 48.37 million input tokens) - The failure result of `Tool not found` when the tool does not exist is the signal required for model change strategy.
  `js_add_node_module_dir` pushes the hosting responsibility to the model: the model cannot know which `node_modules` to pass by itself.
  The only thing that can tell it is the skill document, and the host itself can inject the path known by the document. In the future, if the official skill needs to carry a third party
  Package, use host injection, do not open configuration tools for the model.
- Import of model code therefore only supports `node:*` built-in modules and absolute `file://` URL based on skill root, bare package name
  Not parsed. The bootstrap of the two official SDKs is originally in this form.
  (Correction 2026-11-09: This sentence is only true for dynamic `import()`. `require` is created by `createRequire(cwd)`, and the bare package name is obtained from the workspace
  `node_modules` parsing; for current rules, see `### js` in the root directory `docs/mcp-stateless-node-repl.md`. )
- Deletion only affects executable paths. Historical playback rendering still relies on `packages/shared/src/tool-identity.ts` and
  Name mapping in `packages/ui/src/lib/nodeReplToolDisplay.ts`: Those two places only read the history transcript
  toolName has nothing to do with the current `tools/list`. Deleting it will cause the calling block of the old session to degenerate into unknown fallback renderer.
  The playback contract and the model visibility are two different things, so do not delete them together.
- Node REPL MCP server reuses the execution engine through `@pixcode/core/repl`, and browser client passes
  `@pixcode/core/browser-client` access; it is forbidden to enter the Agent, Bash registry and workflow compiler from the core main entrance.
  App, normal CLI, SEA retain existing plugin-host adaptation and tooling contracts, build dependency graph and real bundle handshake/execution
  To jointly verify this boundary, see the root directory `docs/browser-use/browser-use-plugin-runtime-boundary.md` for details.
- plugin-host is imported into the CLI main before the common Agent runner and Provider modules; retain environment cleanup,
  SEA tool preparation, broker authentication, argv and contract exit, it is prohibited to use plug-in parameters as Agent configuration parameters.
- The JS schema, result metadata and browser broker protocol of the MCP server are imported through their respective public sub-entries,
  Do not evaluate the general entry of contracts/shared; keep the original schema and protocol implementation, and do not copy the lightweight version verification.
- MCP tool call must put session/turn/trace into request `_meta`; browser bridge must go through the current session
  Authenticated native IPC broker back to `BrowserControlPort`. MCP child is prohibited from directly referencing the specific implementation of desktop/main/runtime.
  It is also prohibited to guess the session identity based on cwd/workspacePath.
- official plugin host only briefly restores the CUA Helper's socket/token during the call to the plugin `main()`; `serveStdio`
  The server factory is delayed until MCP initialize. Therefore `node_repl` must be captured before `main()` returns
  Construct a shared-host CUA runtime. The factory can only reuse the runtime and cannot read `process.env` again. Worker only receives
  The second-hop bridge socket/token created by the runtime prohibits obtaining the original credentials of the Helper:

  ```text
  plugin host restore Helper env
              |
              v
      node_repl main() -- capture --> shared-host CUA runtime
              |
              +-- return --> plugin host cleanup Helper env
              |
      MCP initialize --> deferred server factory --> captured runtime
  ```

- `tabs.list()` returns `TabInfo[]`, you must use `tabs.get(info.id)` to obtain `Tab` again when restoring control. Controlled list is empty
  It does not mean that the backend is disconnected; if you want to continue to control the user-visible page, check `browser.user.openTabs()` again and explicitly claim,
  New tabs are allowed to be created last to avoid duplication of pages.
- When the turn ends, only the pending browser request of the turn is cancelled, and the tab cannot be closed implicitly. Currently IAB and CLI managed
  CDP allows controlled tabs to be retained across turns in the same process/session; `tabs.finalize()` / handoff / deliverable only
  When backend is truly supported, it expresses state and does not give omission deletion semantics. IAB `closeSession` releases visible tabs to the user,
  CLI managed CDP `closeSession` closes the session context/page because there is no user-visible surface and leaves no
  context to recycle Chromium that it started. This difference must be accurately trimmed by descriptor capability/override.
- CLI headless Browser Use can only be enabled by explicit `--browser-use=headless`, the descriptor must be in real Chromium
  launch + CDP handshake is returned with `type: "cdp"`; `headless` is the launch mode, not the fourth backend.
  The browser-use plugin is disabled, the executable is missing, the stub must not be returned when handshake fails, and it must not be silently downgraded after startup.
  `--prompt`/TUI can inject managed ports; PixCode app-server, Desktop and mobile shared-host links MUST NOT do this
  Start a separate browser runtime.
- stale/missing tab, locator strict violation and locator timeout must retain the stable error code and display it in the message
  The recovery path is given in . strict violation requires fresh `domSnapshot()`, `count()` and the narrower snapshot-proven
  locator, prohibit using `first/last/nth` as a disambiguation shortcut; timeout requires refreshing the DOM and checking count/visibility, prohibiting
  Retry as is or guess a role/name/selector that does not exist in the snapshot.
- `playwright.domSnapshot()` is the default source of truth for page understanding, element discovery and locator construction. Just the latest snapshot
  It is still valid and already contains the target. The model must directly reuse the facts such as role/name/text in it. It must not be used to "view page related elements"
  Then use `playwright.evaluate()` to scan `input`, dump HTML, traverse the DOM or guess CSS selectors. snapshot information
  Refresh the snapshot first if it is incomplete or may expire after interaction; only snapshot and locator reading cannot answer a bounded, read-only
  `evaluate()` is only allowed as a last resort when there is a problem.
- Playwright locator's `TextMatcher` contract accepts both strings and `RegExp`. `node_repl` in standalone VM Realm
  Execute model code, so matcher type recognition must not rely on the current Realm's `instanceof RegExp`; must accept cross-Realm
  Regularize and preserve its source/flags serialization results. This compatibility fix does not change the permissions, side effects, events, or output of Browser Use
  contract and must be covered by regular regression tests created by the real VM.
- The request association of Node REPL Browser broker also belongs to the tool failure contract: after receiving the legal UUID, even if the subsequent strict schema
  If the verification fails, the error return packet must still carry the request UUID. It is forbidden to generate irrelevant placeholder ids in parse/schema error paths, otherwise
  The client will overwrite real parameter errors into `response id mismatch`.
- `playwright.evaluate()` / `locator.evaluate()` executes the incoming JavaScript in the page context, which can be used for page calculations or state changes;
  Use when the high-level locator/action API cannot express the target intent, and keep the script focused and the results observable.
  This error only means that the current browser command failed, not that IAB/tab crashed.
- Ordinary browser side effect does not automatically take screenshots; DOM-first observation, explicit screenshots and tool panel preview metadata are three
  Independent channel. At this stage, screenshot metadata only for tool panel preview is still not generated.
- Before submitting a new round of real user input, the App should obtain the IAB tab summary visible in the current window/workspace in read-only mode.
  Passed to the runtime via a separate `browserAmbientContext` protocol field. core is only in the current round of provider-visible user
  `<in-app-browser-context source="ambient-ui-state">` is generated in content, and persistence/UI still retains the user's original input.
  This context is only an environmental fact and cannot be deduced from the user's explicit selection of IAB, nor can it change desktop continuous vs. web remote
  Replayable routing boundaries; read failures must downgrade to no ambient context without side effects, and the log must not log the full URL.
- The success/failure of `goto()` must be based on the final status of the page. Electron `loadURL()` returns `ERR_ABORTED` if the same
  The secondary navigation has been taken over by a site redirect or SPA, and the current document has been submitted to a URL equivalent to the target, and success should be returned;
  Structured errors are still returned when the current document is not submitted, is still stuck on an old page, or a real network failure occurs, and errors cannot be swallowed uniformly.
- During App/Agent rolling upgrade, the newly added provider-only browser field must be entered into the session/send degradable field collection.
  Compatible parsing must accept both `Invalid params` and `Invalid params — ...` with summary, and only be based on the structured
  `unrecognized_keys` issues decided to omit fields and try again. desktop's `dev:local-cli` must rebuild the CLI bundle before starting,
  Avoid resolver preferentially hitting the old `dist/pixcode.cjs`, causing a false regression of "App new protocol, Agent old protocol".
- Model documents, skills and `js` tool descriptions must use consistent browser selection and recovery order: the target URL uses
  `getForUrl(url)`, use `getDefault()` only if there is no target; reuse browser binding first across turns, and then press controlled tabs →
  user tabs → new tab restore. It is forbidden to loop through the URL, path or resource ID after a direct URL attempt fails. Instead, use the latest DOM,
  Verifiable targets can be found by searching within the site or using the destination connector/API/CLI.
- Changes must cover IAB turn/session lifecycle, locator error, JS model serialization, snapshot-first / read-only
  evaluate model guidance and testing of document selection by manifest conditions; only expanded when adding provider-only ambient context
  The strict schema and runtime request assembly of `session/send` do not add session events and do not add ambient state
  Write user-visible transcript.

## End-to-end link

### 1. Design document

Location: `docs/design/v2/tool/`

Confirm every time the tool is modified:

- Whether specific tool spec needs to be added or updated.
- The single-sentence wording adjustment of prompt-only must also record the provider-visible semantics in the specific tool spec and be locked by the contract test; internal subtypes that are not guaranteed by the tool contract must not be bound in the copy.
-Backend orchestration tools such as Workflow must also check synchronously
  [`15-workflow.md`](15-workflow.md) and [`../workflow-script.md`](../workflow-script.md),
  Because it spans provider-visible tool schema, workflow runtime, session store, sub-session
  Link and workflow state projections (the `/workflows` command was removed on 2026-08-22, the projection itself remains).
- Whether it affects the public life cycle, permissions, result budgets or dynamic tool access, you need to update `README.md` or this article simultaneously.
- Whether there are old fields, old handlers, old adapters, old prompts, and old tests that need to be deleted or migrated.
- Whether it will change the behavior visible to users, the compatibility and migration path need to be written clearly in the spec.

### 2. Contracts layer

Common locations:

- `packages/contracts/src/tools/*.ts`
- `packages/contracts/src/tools/contract.ts`
- `packages/contracts/src/model/index.ts`
- `packages/contracts/src/events/session.events.ts`
- `packages/contracts/src/interfaces/*.port.ts`

Check items:

- Zod runtime schema is the only schema source for the built-in tool; JSON Schema is derived through the unified helper.
- `inputSchema`, `outputSchema`, TypeScript types and export entries synchronized.
- When adding cross-border data, give priority to adding runtime schema or stable interfaces instead of just adding TypeScript types.
- The provider-native tool needs to express the execution mode in the model/tool ​​contract, such as `executionMode`, `providerNative`, `providerExecuted`.
- New fields that will be consumed by usage, event payload, session store, PixCode app-server or compact must be declared from the contracts layer.

### 3. Core Tool declaration

Common locations:

- `packages/core/src/tool/types.ts`
- `packages/core/src/tool/handlers/<tool>.ts`
- `packages/core/src/tool/handlers/index.ts`
- `packages/core/src/tool/registry.ts`

The `ToolEntry` of each built-in tool must be checked:

- `metadata.name`, `description`, optional `modelInstructions`.
- `capability`.
- `inputSchema`, `outputSchema`, `runtimeInputSchema`, `runtimeOutputSchema`.
- `readOnly`, `destructive`, `concurrentSafe`, `requiresUserInteraction`, optional `allowedInPlanMode`.
- `sideEffectScope`, `riskLevel`, `needsApproval`.
- `permission`, `resultBudget`, `timeout`, `cancellation`, `trace`.
- `handler` and optional `formatModelContent`.
- Optional `formatBatchNotice`: When returning `{ source, content }`, the tool will use it as the source after batch settlement
  The system-reminder attachments are ranked after this batch of tool results (not included in tool_result). The settlement code only calls this hook,
  Don't treat a tool specially by tool name or output shape; Read uses it to send `read_truncation_notice`.
  The tool Hook's `tool_hook_context` attachment is written by the same settlement and precedes these batch prompts.
  "Batch results → model entries" has only one function (`toolBatchModelEntries`, `runtime/helpers/tool-result.ts`),
  Main settlement and Memory Agent loops (Extraction, Dream) call it; the new tool result semantics only change here,
  Effective for all callers together.
- Whether registry `toContracts()` projects the fields required by the model, runtime or provider adapter.

Don't just register the handler; the tool declaration is the contract that permissions, scheduling, prompts, adapters, executors, UI, and tests consume together.

### 4. System Prompt and model visible tool description

Common locations:

- `packages/core/src/tool/registry.ts`
- `packages/core/src/tool/handlers/*`
- `packages/core/src/runtime/methods/context-usage.ts`
- `packages/adapters/src/model/*`

Check items:

- Whether the tool requires exclusive usage rules, such as when to use it, when not to use it, how to cite the results, whether the file must be read first, and whether the source must be provided.
- Whether the tool belongs to a specific agent tool pool. `Glob` / `Grep` were originally designed as Explore-only built-in tools;
  The current default embedded search branch will hide them in the main agent and `Explore` child runtime,
  non-embedded/direct fallback branch before putting them in provider `tools` array. Adjustment branch
  gate, the registry filtering, toolAllowlist intersection semantics and related tests need to be updated at the same time.
- Tool-specific rules belong to the provider-visible description of the tool by default. PixCode’s `modelInstructions`
  Is a structured complement to tool prompt, spelled in by `ToolRegistry.toContracts()`
  `ModelToolContract.description` instead of being stuffed into the system prompt as a long text.
- PixCode does not mirror normal tool lists, runtime metadata, or tool usage rules in the system prompt; this information must
  Enter the provider with the `tools` array of the model request. debug/usage can display tool prompt occupation,
  But it cannot be a second description visible to the model.
- The tool description should be clear enough to fit the model selection tool; complex behaviors should be placed in `modelInstructions`, but in the end it will still depend on
  tool contract and enter provider tool description together.
- Only change the provider-visible prompt, but also go back to the corresponding tool spec to explain the source and adaptation points, and supplement the contract test certificate
  `ToolRegistry.toContracts()` can project new descriptions; when adjusting prompt, you must check the actual tool pool of this project.
  Avoid writing unavailable tools or processes into the visible specification of the model.
- If the boundary description of prompt is not completely consistent with the current runtime behavior, it must be written clearly in the specific tool spec.
  PixCode's adaptation differences do not allow the model to see a tool promise that the code cannot deliver.
- The native `bfs` / `ugrep` / `rg` used by Bash embedded search belongs to the tool runtime contract. adjust its version,
  When building parameters, static dependencies or distribution paths, they must be updated synchronously
  [`embedded-search-native-build.md`](../../../../../../docs/runtime-tools/embedded-search-native-build.md),
  And enter the execution adapter from the handler of the real Bash tool entry, use the real product E2E to cover the fixed preparameters, stdin, exit code, early closing of the pipeline, matcher coverage, special parameter bypass and compression/archive search;
  By default, Bash prelude must directly execute native programs. When `bfs` / `ugrep` is missing, it will fall back to system `find` / `grep`.
  `rg` is only implemented when the shell lacks executable commands; you cannot just use mocks or fall back to Node / WASM to system commands
  The forwarding layer is proven to be available. `grep` special parameter bypassing must maintain both the Bash prelude's shell glob and the internal CLI
  Regular contracts; `-[Zz]*`, `-[!-]*[Zz]*`, `--null`, `--null-data` retain GNU grep's null-data
  Semantics and wrapping around system commands, ugrep compresses searches using the unambiguous `--decompress`.
- Usage boundaries, option organization and prohibited abuse scenarios of user interaction tools (such as `AskUserQuestion`)
  You must enter `modelInstructions`, otherwise the model will only see a dry and short description, and it is easy to ask less questions, ask the wrong questions, or misunderstand the information.
  Treat clarification issues as normal approval.
- Whether the current date, workspace, skills, user instructions and other contexts are correctly referenced by the tool prompt.
-Whether context usage / debug can see tool prompt occupied.

### 5. Model Request and Provider Adapter

Common locations:

- `packages/adapters/src/model/transform.ts`
- `packages/adapters/src/model/runner.ts`
- `packages/adapters/src/model/registry.ts`
- `packages/adapters/src/model/catalog*.ts`
- `apps/pixcode-cli/packages/bootstrap/src/model-factory.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/types.ts`

Check items:

- Whether `ModelToolContract` contains all fields required by the provider.
- Whether the common client-side tool is correctly mapped to the AI ​​SDK/provider function tool.
- Whether provider-native/server-side tool is mapped according to provider kind and model capability. If not supported, it will be fail-closed or not projected.
- Anthropic-compatible is not equal to Anthropic-native; WebSearch can only have a separate allowlist for Anthropic baseURL hosts that have been confirmed to support server-side search.
- Whether the schema keywords, field names, and blocked/allowed rules that are not supported by the provider are normalized at the adapter layer or an error is reported.
- Anthropic-compatible JSON response may return missing `signature` / `redactedData`
  The `thinking` block. Reason for fix: AI SDK will follow Anthropic native schema
  Verify the integrity of thinking. The lack of signature will make internal non-streaming methods such as WebFetch
  The call to `generateText` fails overall; the adapter must delete such unverifiable
  thinking block, keep text, usage and stop reason, do not forge empty signatures.
- Whether tool input stringification, provider tool call id, providerExecuted, server tool result, citations, and usage are normalized.
- Streaming function call parameters must be assembled by `toolCallId` at the adapter layer:
  `tool_input_delta` is only staged as a retry-safe prelude; once the JSON parameters are complete,
  adapter generates a unique provider-neutral `tool_call` and repeats for the end of provider
  `tool-call` removes duplicates. PixCode Protocol / app-server should not directly expose every high-frequency parameter
  delta is given to the UI, and the stable state should be demonstrated through subsequent `tool.updated` lifecycle events.
- openai-compatible,anthropic-compatible,gateway,local provider Does the compatibility layer need to be separated? gate.

### 6. Permission, Hook, Mode and Scheduling

Common locations:

- `packages/core/src/permission/*`
- `packages/core/src/tool/scheduler.ts`
- `packages/core/src/runtime/methods/tools.ts`
- `packages/core/src/tool/executor.ts`
- `packages/contracts/src/hooks/*`

Check items:

- permission `patternSources` whether to override path, command, domain, toolName, input or custom sources.
- Whether allow/deny/ask, mode, allowedTools, disallowedTools, plan/read-only restrictions are still correct.
-Whether the `PreToolUse` / `PermissionRequest` / `PostToolUse` / `PostToolUseFailure` hooks need to see the new fields, and whether the hook should be re-normalized after modifying the input.
- The additionalContext of tool Hook only takes the `tool_hook_context` attachment after the tool batch; it is not allowed to spell back tool_result,
  tool result budget or `tool_call_result` event. When a single line exceeds 10,000 characters, it will be wrapped into a `<persisted-output>` shell.
- The `PermissionRequest` hook interacts with the broker in a concurrent racing relationship (`../permission-responder-race.md`):
  The broker response channel must be established immediately after the confirmation window is visible. Hook stuck/failed will only cause it to retire and must not block user responses.
  It cannot be converted to deny. Changing the ask path must not reserialize the two.
- Whether `SessionStart` / `UserPromptSubmit` / `Stop` of runtime lifecycle hooks still correctly injects additional context before and after tool execution, and does not bypass permission, mode, scheduler or tool contract.
- The `Stop` hook requires whether there is a continuation upper limit when continuing a round to avoid hook feedback causing infinite turn loops.
- Whether the scheduler is correctly concurrent or serial by sideEffectScope, concurrentSafe, requiresUserInteraction, destructive and session state.
- provider-native tool should not enter client-side executor;Merroneous execution must fail-closed.

### 7. Executor and Handler

Common locations:

- `packages/core/src/tool/executor.ts`
- `packages/core/src/tool/executor/*`
- `packages/core/src/tool/input-normalization.ts`
- `packages/core/src/tool/handlers/<tool>.ts`
- `packages/core/src/tool/handlers/<tool>-*.ts`

Check items:

- For input, use adapter universal normalization first, and then use executor tool-aware runtime schema.
- The handler only expresses business intentions; external I/O goes through the port/adapter.
- handler returns stable when expected tool-specific failure is detected during existing execution
  `errorCode + message`; executor general assembly structured error and provider-visible
  `<tool_use_error>` must not be branched by specific tool name. The success output and normal execution order are not changed by this.
- State races, I/O failures and cancellations still take abnormal paths; don’t treat unexpected failures in order to eliminate all `throw`
  Disguised as business rejection.
- Timeout, abort signal, user cancellation, permission denial, and hook denial can all reach the correct error path.
- Whether outer life cycle events such as app/session shutdown, CLI exit, TUI session switching or app-server closeSession can also be passed to the cancellation/cleanup path of the corresponding tool; it cannot only cover "single call timeout or user cancellation".
- CLI process-level shutdown signals (`SIGINT`, `SIGTERM`, and POSIX `SIGHUP`) must first enter a unified cleanup and then exit the process; adapters holding detached child processes, process groups, background tasks, or long connections cannot rely only on the abort signal of a single command.
- Error retention cause and stable error code do not rely on error text for process judgment.
- Dynamic read-only or dynamic risk need to have clear functions and tests, don't just rely on tool names.
- The handler output must pass runtime/output schema verification.

Executor is the controlled execution entry of client-side tool. `packages/core/src/tool/executor.ts`
Only the public facade is retained, and the interior is split according to the following boundaries:

- A single tool call orchestration is only responsible for string normalization, schema verification, hook, permission, handler, result serialization, event and background task tracking.
- permission flow is only responsible for persistence of permission service, project rules, broker request, PermissionRequest hook and permission update; handlers cannot be executed directly.
- The hook flow is only responsible for constructing the hook input, interpreting the hook output and additional context; after the hook modifies the input, it must return to the executor main process for re-normalization and verification.
  The additional context of the tool Hook is formatted by the hook flow and the executor is put into `ToolExecutionResult.hookAdditionalContexts`
  (Same for success, failure, PreToolUse rejection and early failure), written as an attachment by the settlement.
- result serialization is only responsible for `resultBudget`, artifact writing, model visible content and byte truncation; Hook text is not appended. UI diff displays, event projections, and logs should not reverse model visible text.
- The background task tracker is only responsible for task polling and background task session events; it must not affect the success/failure results of the current tool call.
- batch/schedule is only responsible for the synthesis of concurrent groups, blocking failure and skipped tool results; it must not bypass the permission, hook, timeout and trace propagation of a single tool call.

`createToolExecutor`, `ToolExecutor`, `ToolExecutorImpl` must be maintained when splitting the executor
The external export path is compatible and proves trace, permission, hook additional context, resultBudget/artifact,
There is no behavior change for skipped result and background task events.

Tool Agent Trace is uniformly established in the outer layer of a single call Executor, and the handler is not buried separately:

- The Span name uses the canonical tool name parsed by Registry, and alias does not generate the second set of indicator dimensions.
- Parent fixedly selects the current Step, and falls back to the current Turn when the Step is missing; business must not be passed to OTel
  `traceId` / `spanId` / `parentSpanId`.
- Scope must cover the entire link of validation, hook, permission, handler, serialization and result budget;
  Span is not built for streaming progress, background polling or single output chunk.
- Success, permission denial, cancellation and failure are mapped to controlled Tool Outcome respectively; errors only pass the original `unknown`,
  Code, desensitized message and fingerprint are extracted uniformly by Telemetry Sanitizer.
- `outputBytes` / `outputTruncated` only reads the structured serialization metadata generated by the Executor,
  Do not read or upload tool input, full output, file paths, or commands.
- Telemetry Port Optional and default Noop; export failure shall not change tool results, permissions, timeouts, cancellation or
  background task semantics.

For the corresponding implementation of the Trace master specification, see
[`../../../../../docs/trace/cli-agent-telemetry.md`](../../../../../docs/trace/cli-agent-telemetry.md).

### 8. I/O Adapter and cross-platform boundaries

Common locations:

- `packages/adapters/src/fs/*`
- `packages/adapters/src/exec/*`
- `packages/adapters/src/http/*`
- `packages/adapters/src/storage/*`
- `packages/adapters/src/mcp/*`
- `packages/adapters/src/skills/*`

Check items:

- Use Node `path` / `url` / workspace resolver for file paths, without handwritten separators.
- Use parameter arrays for subprocesses to avoid shell string concatenation; consider Windows `.cmd` / `.exe` and whitespace paths.
- Adapters that hold external processes, connections or background tasks must expose clear shutdown/close semantics to ensure that the resources pulled up by themselves can be recycled when the host app is closed, instead of leaving cleanup responsibilities on the handler or UI.
- Adapters that use independent process groups, detached spawn, PTY, background runner or exec-server must also define the cleanup entry when the host process receives the shutdown signal; otherwise, the parent process's abnormal exit will bypass the session finally, leaving a child process tree that can still run.
- The process cleanup strategy must distinguish between explicit stop and pipe drain after root's natural exit, and maintain the boundary between tool-specific and general execution; when fixing a shell's cross-process group cleanup, the same capability must not be spread to the natural completion path or other command modes.
- The network adopts a unified HTTP adapter, retaining proxies, certificates, common request total timeouts, retries, audits, and error normalization; long connection protocols such as SSE must separately define the event interval idle timeout and cannot reuse the common HTTP total timeout.
- Writing to storage/session/artifact requires atomicity, concurrency control and trace.
- Adapter output errors must be structured, core does not parse provider or system error text.

### 9. Result serialization, budgeting and Artifact

Common locations:

- `packages/core/src/tool/executor.ts`
- `packages/contracts/src/tools/*`
- `packages/contracts/src/interfaces/tool-artifact-store.port.ts`
- `packages/adapters/src/storage/*`

Check items:

- `outputSchema` Whether to override successful output.
- `formatModelContent` Whether to output only the summary required by the model without leaking large content or sensitive information.
- Whether the inline, model, preview, and artifact strategies of `resultBudget` are reasonable.
- After the large output artifact is written, whether the tool result event contains uri/path, original size, return size, truncated, and budgetStrategy.
- Whether binary/image/PDF/structured blocks have independent content blocks or artifacts and are not compressed into unreadable strings.
- If the tool result needs to pass media such as images/PDF back to the model, provider-visible
  tool result must retain structured content block, such as AI SDK
  `output: { type: "content", value: [{ type: "image-data", data, mediaType }] }`.
  UI, event, DB and debug can use text summaries or artifact references, but cannot compress media results into
  JSON string and then sent to the model, base64 cannot be persisted as ordinary tool output text.

### 10. Session Event, Message History and Persistence

Common locations:

- `packages/contracts/src/events/session.events.ts`
- `packages/contracts/src/events/event-reducer.ts`
- `packages/core/src/agent/message-history.ts`
- `packages/core/src/runtime/methods/message-persistence.ts`
- `packages/core/src/runtime/methods/compact-*.ts`
- `packages/core/src/runtime/methods/resume.ts`
- `packages/adapters/src/storage/*`

Check items:

- Whether events such as scheduled, started, progress, result, error, batch, model streaming, server tool use, etc. need to be added or expanded.
- Whether toolCallId is stable across provider, assistant message, tool result, replay and UI.
- storage/provider wire is illegal tool call. When using a fixed non-empty placeholder name, the placeholder string cannot be illegal at the same time.
  discriminator: live must use the original illegal field judgment, resume must use explicit persistence metadata judgment; no
  Metadata tool / alias / MCP calls with the same name are still executed and displayed as normal tools. Illegal for failing to satisfy the public protocol schema
  lifecycle events should stop in the internal recovery chain and placeholder names should not be projected to the product layer as normal `tool_call_scheduled`.
- message history Whether to save tool results, provider metadata, server tool blocks, citations or encrypted content required for the next round of the model.
- session persistence, resume, compact, rewind, fork whether to retain or rebuild enough context.
- Whether the bounded projection of tool result display is written to both live `tool_call_result` and
  versioned metadata of completed tool part; resume, app-server load, and TUI initial transcript
  Must consume persistent metadata. Metadata JSON requires runtime schema verification, when old data is missing fields
  Remain readable and downgrade to legacy output.
- Currently registered non-file display variants must maintain the following contract:
  - `local_agent_message` contains only `status`, optional `error` / `message`, both text fields are limited to 4 KiB UTF-8 each.
  - `task_stop` only contains `taskId`, `taskType`, `message`, optional `command` / `truncated`, `command` and `message` are limited to 16 KiB UTF-8 each.
- **TODO(TUI display parity)**: TUI's live `ToolCallResult` and persisted transcript adapter currently only materialize `file_diff`. When TUI maintenance is subsequently resumed, the two paths must reuse the same exhaustive display adapter to generate bounded semantic output for `local_agent_message` / `task_stop`; legacy raw output must not be repeatedly rendered after the structured display is recognized, and live event and restored transcript tests must be supplemented respectively.
- When the file mutation tool generates a checkpoint, the event must retain both the user message anchor and the tool/assistant message anchor; compact, resume, rewind, and fork can only reconstruct the relationship between the active chain and the workspace snapshot through these stable anchors later, and cannot reversely parse the tool text or temporary runtime state.
- Whether event reducer and usage summary consume new fields without repeated counting.
- User-visible one-time prompt sources carried by persistent events must be projected as stable facts, but only by the client in real time
  `online` is triggered when the frame is first observed; `initial`, `recovery`, historical snapshot and repeated delta only restore the state,
  The prompt must not pop up again. Desktop `desktop-continuous` and mobile phone `web-remote-replayable` are in their own
  The delivery boundary executes this rule, and relay/main does not save the prompt status.

### 11. TUI, PixCode app-server, Debug and Observability

Common locations:

- `packages/tui/src/app-events.ts`
- `packages/tui/src/app-tool-transcript.ts`
- `packages/tui/src/app-copy.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/*`
- `packages/debug/*`
- `docs/design/v2/debug-*.md`

Check items:

- Whether TUI can display tool start/progress/result/error, approval, diff, network, todo, background or server-side tool status.
- TUI tool display should prioritize consumption of `tool_call_scheduled.payload.input` and
  Structured projection of `tool_call_result.payload.result.display`; the same
  The pending/running/result/error of `toolCallId` should update the same transcript part;
  Streaming text and tool part must maintain the original order within the same assistant step through `assistantMessageId` / `toolCallId`, rather than parsing the visible results of the model in reverse or repeatedly appending disconnected status lines.
- TUI tool transcript part should not add the entire left gutter; the title and adjacent assistant
  Content alignment, detail, diff, and output only use the local indentation required by their respective semantics.
- TUI headers for file class tools must preferentially use the structured `file_path` to generate an audit-friendly short path.
  The path within the current workspace displays the workspace-relative path; the path outside the workspace displays the complete path.
  The error description is displayed as error style text below the tool part, without `Tool <name> failed`
  This lifecycle text is treated as the only visible information.
- TUI approval prompt should give priority to display `input.description` as a user-readable description for command input;
  Policy metadata such as `riskLevel`/`mode` is not displayed in the panel, and the command preview only displays `input.command`
  value to avoid mixing full JSON input or permission policy reasons into the confirmation content.
- Whether PixCode app-server can forward tool call update, permission request, usage update, background task, prompt result usage.
- V4 cold hydration can use the derived index maintained by tool row delta to speed up the closing of the turn final state, but the snapshot is still
  Authoritative state; index must be updated with terminal/background/rewind and between clone/adopt, strict replay and
  In batch hydration, isolation and final state are maintained equal, and the timeline delta order cannot be changed.
- PixCode app-server permission request options must be consistent with the current client contract: normal tool at least projection
  `Allow once`, `Always allow in this project` and `Deny`, where project allow must be returned
  Project-level `permissionUpdates` cannot be reduced to a one-time allow.
- User Deny with normal interaction permission must align provider-visible `tool_result.content` to stable deny
  Copywriting: `The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.`; Policy or hook rejections still retain their respective reasons.
- V4 permission can declare `freeText` input capability. Non-empty feedback submitted by the user when Deny must pass the same
  `resolveInteraction` answer Enter the rejection `tool_result.content`, the format is stable rejection copy followed by a space,
  `To tell you how to proceed, the user said:`, and then put `<trimmed feedback>` on a new line; user message, steward or
  Customize permission decisions. Desktop continues `desktop-continuous`, Web/mobile remote continues
  `web-remote-replayable`, legacy/TUI/bot maintains normal Deny compatible paths.
- Whether Debug can observe model request, tool call, I/O, permission, retry, artifact, queue, usage and trace.
- Whether copy registry needs to add copy to avoid UI text from being scattered.
- Whether sensitive input, secret, complete user content, and large output are controlled by log/trace/redaction.

### 12. Configuration, capabilities, extensions and compatibility

Check items:

- For new configurations, config/session/project/CLI parameters are used first; spec must be written before adding `PIXCODE_` environment variable.
-Whether model capability, provider kind, MCP capability, plugin namespace, subagent tool pool affect tool visibility.
- When deleting the old implementation, whether the export entry, tests, docs, migration, and legacy aliases are processed synchronously.
- Dynamic tool / MCP tool must go through capability declaration, schema normalization, namespace isolation and permission closure.

## Special Tool type supplement

### Client-side tool

Ordinary built-in tools are executed by PixCode executor. Focus on checking handler, adapter I/O, permission, scheduler, resultBudget, artifact, events and UI.

If the client-side tool allows early execution while model SSE is still open, it must also be checked synchronously
Defined in `docs/design/v2/model/streaming-tool-execution-and-recovery.md`
ledger, recovery anchor, provider-safe transcript builder, cancellation semantics and interruption recovery
Test matrix. You cannot just call the executor in advance; it must be proven that repeated tool execution will not occur.
orphan tool result or provider-visible dangling tool call.

After the early execution exception, the flow ends and rollback or synthetic recovery continues to create a new ToolPart, and the callID is used.
and statement number. Reusing the old partID will preserve the first insertion position, allowing the completed rollback Read snapshot to be replaced by the older
Read coverage. Model hydration Press callID to select the last newly created part in the same assistant, and then press
Completely declares the sequence number to restore calls/results; when the sequence number is missing, the original order of the selected record is retained, and the latest unfinished record is still restored.
is interrupted result. The UI and file reading state continue to consume the original parts.
The test must cover rollback success, failure, failure to write again, late batch start after recovery, and multiple entries in the same file
Read's rollback/cold recovery/rewind/Edit links. This fix does not adjust permissions, execution timing, error content, and database
Structure or desktop continuous / mobile replayable delivery boundary.

When the execution scope model (such as Highspeed) fails in the middle of SSE and switches to the session model, the same must be done as above
provider-safe settle instead of just abort handle and log `tool_abandoned`. Complete `tool_call` created
provider-visible obligation: the completed result is submitted as is, cancellation result is submitted first during operation, and synthetic interrupted result is submitted in unknown status.
Assistant tool call and tool result are written into live history and durable ToolPart in pairs; re-run is not allowed after switching and cold recovery is allowed.
No `pending`/`running` or additionally crafted interrupted results are allowed. The input to `tool_call` is not yet fully formed and is still directly
void. The test must cover both the tool returned and tool execution interruption flows, and compare the pre-switch live request with the cold recovery history.

### Provider-native / server-side tool

Provider-native / server-side tool can be exposed directly in the main model request, or it can only be used as a
The client-side tool's internal side request capabilities. WebSearch currently targets side request
Form: main loop registers ordinary `WebSearch` client-side tool; `web_search` provider-native
The contract only appears in requests inside the `WebSearch` handler. The outer `WebSearch` must be complete
After ToolExecutor, permission, hook, scheduler, event, resultBudget and tool result
history. Key points to check:

- There is provider-native execution mode in the contract.
- model adapter spell it into provider tool schemas instead of normal function tool.
- Compatible endpoints must confirm support for provider-native schema; currently only Anthropic provider kind and baseURL host is `account-provider.cn`, `z.ai`, `deepseek.com` or their subdomains are allowed to project `web_search_20260209`.
- If the provider-native tool directly enters the main model request, the runtime does not call ToolExecutor to execute it;
  WebSearch does not take this path.
- If the provider-native tool only serves side requests, the outer client-side tool must still pass through
  ToolExecutor, permission, hook, scheduler, event and resultBudget.
- When restoring or adding a directly exposed provider-native tool, you must confirm that it is not built-in registry
  Register as a client-side tool with the same name, otherwise `ToolRegistry.toContracts()` will give priority to generating ordinary
  function tool, adapter will not enter the provider-native helper branch.
- providerExecuted / server tool use / citations / usage into events, history, persistence and presentation.
- There are still model usage rules in the provider tool description, and such rules are no longer mirrored in the system prompt.

### User-interaction tool

For example AskUserQuestion. Key points to check:

- `requiresUserInteraction`, permission broker, TUI/PixCode app-server request-response, pending/resume, non-interactive session degradation.
- The interaction process should not be hard-coded in TUI, but PixCode app-server must also be able to host it.

### Background / long-running tool

#### Todo122: Subagent selection failure reason

Selection failure continues to be blocked by the same resolveSubagentSelection; only error output is added. Six public selectionIssue
Enter the existing context.reason and retain the selectionIssue original log field. Use short bilingual messages in Chinese and English for specific reasons,
Avoid losing the readable reason when only the message is retained in the background; the stable reason mark and the original selection identity are retained with the message.
No new special protocols will be added. Only when a valid selection exists will its identity be projected to context.providerId/modelId, without impersonation.
The original selection before the failure has been executed. Foreground executor, background error notification, V4/UI prompts and copy reuse existing paths.
Do not change the input schema, permissions, scheduling, inheritance/override priority or failure conditions, do not query accounts, do not write selections,
Without Key, Header, full configuration text or session text. The tests cover real error projections, tool results and front and backend runners.

For example background subagent or background Bash. Key points to check:

- Todo99 Hosted Worker's explicit Subagent reuses the same process application by injecting port before creating sub-execution
  Public effective selection of Registry snapshot; parsing failure blocks and cannot return to the parent model. The original profile is not written back.
  It has been fixed internally that override is resolved before profile, and implicit inheritance continues to use the parent execution model; Factory only verifies accurately,
  No longer corresponds to the account. Ordinary, nested, workflow/script sub-runtime must pass the same port; independent CLI is not connected yet.
  Do not add Tool schema, permissions, events, persistence fields, nor change desktop continuous / mobile replayable.
  Verification must include real sub-runtime modulation and requests, and do not replace the entire link with helper single tests.

- The Markdown contract is subject to Todo97's subsequent ruling: the formal fields are `model` / `thoughtLevel`, and the intermediate state `modelSelection` that is not online will not be read or reverse migrated. Internally the protocol continues to use structured ModelSelection, which should not be confused with Markdown fields.
- Published old Provider values ​​are only converted during the initial migration phase of the user data directory. Official readers no longer perform old identity conversion; files outside the scope of projects, plug-ins, etc. are not automatically rewritten. Old identities cannot be resurrected via ModelFactory aliases. Todo99 only parses the official selection after migration and does not re-implement the migration.

- task id, status, progress, completion/error, cancel/resume, session event store and user-visible notification.
- `SendMessage` will not go through the `Agent` tool executor when restoring terminal local agent; this path continues to publish only
  `SubagentSpawned(background=true, resumed=true)`. V4 must be in the same projection transaction
  Use this fact to restore the subagent row and create a cancelable background work with the same `agentId`; when reusing the row
  The `parentToolCallId` display anchor of the original `Agent` tool call must be retained and cannot be used for this `SendMessage` call id.
  Overwrite, and a second started event cannot be reissued to represent the same state transition.
- The `childSessionId` of the Background Agent is a stable related field that drills down from the parent session to the complete child session:
  Agent launch output / runtime task snapshot -> `BackgroundTaskStarted/Updated/Completed` ->
  PixCode Protocol V4 `backgroundWorks` must be preserved on a piece-by-piece basis; the UI must not be required to start from tool result text,
  subagent row or `workId` re-guessed. When old events are indeed missing fields, they can only be downgraded to ordinary status items that cannot be drilled down.
- The child session's own `Write` / `Edit` file digest must continue with the child's
  The `checkpoint_created` artifact and final state `model_complete.fileChanges` are sources of truth and are projected to the child
  turn header. `querySource=subagent` can only release this workspace summary, and cannot take the opportunity to change child usage,
  The input box or other editable session capabilities are projected into the main session semantics; the read-only details on the right can be independently opened for preview/apply rewind.
- When the child runtime still needs to be revoked after it is released, the checkpoint association and workspace-only rewind state are reused respectively.
  `session_entry` persists; cold resume’s `SessionResumed` creates a new raw event epoch, but V4 transport
  The sequence must continue to be monotonous to prevent the high water level of the old detached child from swallowing up the new undo events.
- The child tool lifecycle generated within the subagent / background task uses the child session persistent event as the source of truth; mirrored to the parent runtime
  `source: "subagent"` events are only used by compatible consumers, runtime diagnostics and telemetry, and are not utility facts for the parent session. PixCode Protocol V4
  ProductProjection must identify the source before row materialization, and the foreground/background must not generate the parent conversation.
  `ToolCallRow`, plan or file summary; full tool history is only materialized in `conversation/<childSessionId>`. parent conversation continues projection
  Agent/Task lines, subagent manifest, background work, and blocking interactions with subagent origin. This boundary also applies to the desktop
  `desktop-continuous` and mobile `web-remote-replayable` cannot just filter in renderer and let snapshot/replay retain dirty rows.
- The third startup entry of dwf run is the model tool `ResumeWorkflowRun` (following the submit path of CreateWorkflow and v4
  After the `resumeWorkflowRun` command, 2026-08-29). It returns the same `backgrounded` shape as CreateWorkflow
  (`{status:"backgrounded", backgroundTaskId ≡ runId}`), the automatic tracking of the executor is triggered by the output shape rather than by the tool name;
  The per-tool life cycle dispatcher is named by `isDynamicWorkflowRunDispatchToolName` (CreateWorkflow ∪ ResumeWorkflowRun),
  The registry inherits the existing merge semantics and retains the `parentToolCallId` of the original CreateWorkflow tool row (details page join across resume
  chain continuously).
- `registerRuntimeBackgroundTask` must reset the **final state settlement surface** of existing entries when the heavy arm dwf is run (notified/error/
  completedAt/exitCode/resultText/pid) while retaining the **identity face**(agentId/agentType/parentToolCallId/
  turnId / description / startedAt); `outputFile` is reserved intentionally (dwf never writes it, existing is reserved only for product externalization).
  Root cause: the same process cancel final state → resume without restarting, the remaining `notified:true` will make
  `claimRuntimeBackgroundTaskNotification` is rejected and the final state model notification of the restored run is swallowed - the v4 command path has the same problem as the tool path.
- No hard stop is required with the number of tool calls; it relies on cancellation, timeout, provider retry upper limit, token/context limit and user operation.

### Session-state tool

For example Todo. Key points to check:

- Create future executions (such as `CronCreate`), the persistence model must read the session stable model and is prohibited from reading the current Turn ad hoc execution model.Highspeed, leisure time model, etc. turn-scoped overlay Can only serve the current Turn; Even if the tool is overlay Executed during the effective period, it must also be saved. overlay Session model before installation to avoid ad-hoc provider Future tasks cannot be resumed after cleaning.
- The temporary model cannot reversely change the visibility of future task tools: Highspeed user Turn still allows `CronCreate`; the actual Automation Turn uses `automationId` as the final execution boundary, must ignore the acceleration `modelSelection` and `modelExecution` of the same round misinformation, and hide the Automation writing tool according to the existing rules.
- session store, event reducer, resume, compact summary, TUI/PixCode app-server projection.
- session-only side effect and workspace/system side effect Declare separately.
- `readOnly` is only used for checking tools that will not change the session/workspace/system/network state. Tools that write session status should declare `sideEffectScope: "session"` and set permissions based on whether they are allowed to be used in plan mode; do not mark session mutations as read-only to avoid approval.
- `allowedInPlanMode` only allows control tools that explicitly release `sideEffectScope: "session"`, `destructive: false`, `needsApproval: false`; it cannot release workspace/system/network side effects, nor can it override global/project deny/ask rules. A typical use is for the child runtime to write the session-local response queue to its coordinator.
- The session-state tool used to complete long-running target/goal must write "Plan, todo, checklist, stage completion, budget exhaustion or stopping work are not evidence of completion" into the model's visible description or prompt, and require the model to complete the audit based on real artifacts, command output, tests, PR status or user confirmation.
- If the results of the session-state tool require two-stage confirmation, such as goal completion verifier, priority is given to making the verifier a runtime gate and configurable switch, and no new persistent state is added; model continuation prompts, stable state events, UI/PixCode app-server state projection and test coverage when the verifier fails must be defined. Existing long-running goals are still projected to the old client through the compatibility event `target_changed` and PixCode app-server `_meta.pixcode.target`; the current model visible goal tool is only `GoalRead`, and no new or restored `GoalCreate` / `GoalUpdate` / `Target*` such model visible state change tools are allowed.

### Discovery-backed instruction tool

For example Skill. Key points to check:

- Discovery roots, upward traversal boundaries, same-name priority, and compatible directory order must be written into the specific spec; handlers should not guess paths on the fly.
- When discovery only returns metadata, it is necessary to prove that the body is still read on demand through the adapter/port according to the tool call, and continues to propagate cancellation and trace.
- Skills with the same name, no permissions, missing frontmatter, too large or unreadable must enter the diagnostics or stable error path, and model visibility cannot be changed silently.

## Minimum test matrix

Each tool change must be covered by at least risk selection:

- contracts: schema success/failure, default values, old field removal, JSON Schema projection.
- core: ToolEntry contract integrity, registry projection, system prompt non-mirror tool, input normalization, permission, scheduler, executor, handler success/failure/cancellation/timeout.
- adapters: I/O port behavior, provider mapping, provider error normalization, cross-platform path/exec/network.
- runtime integration: model tool call -> executor -> tool result -> message history -> next round of requests.
- events/persistence: session event, store, resume, compact, rewind, usage summary.
- TUI/PixCode app-server/debug: user visible status, approval, result display, usage, trace.
- regression: related packages typecheck, lint, and targeted tests that can prove the link.

If the change touches a shared contract, runtime, executor, session event or model adapter, you cannot just run a single handler test; at least run the typecheck and related integration tests of the corresponding package.

## Check before submission

### Subagent Computer Use boundary（2026-08-18）

The official CUA sub-agent restriction is not the prompt constraint, but the provider-visible surface and producer
Double tool boundary for execution backstop. Implementation details and stable bugs see
[`docs/cua/2026-08-18-subagent-computer-use-unavailable-spec.md`](../../../../../docs/cua/2026-08-18-subagent-computer-use-unavailable-spec.md).

- Core must use the authority result of `computeOfficialCuaServerNames` and must not match by server/tool ​​string.
- wildcard child filter borrowed MCP snapshot; explicit CUA server/tool/selector/Skill fails before model request.
- SkillPort's discover/load must filter the official `computer-use`, and retain the third-party Skill with the same name.
- CUA producers must check namespaced `runtime_scope` before kill-switch, broker and handler.
- Visibility of master agent canonical/alias, permission group, protected frame and other MCP remains unchanged.

- The spec has been updated to indicate whether the old behavior is retained, migrated, or removed.
- Unrelated dirty changes are not mixed into the same commit.
- No direct I/O across adapter/port.
- system prompt does not declare tools repeatedly; provider-visible tool description / model request tools / adapter projections are consistent among the three.
- permission, sideEffectScope, concurrentSafe, destructive, requiresUserInteraction do not contradict each other.
- outputSchema, runtimeOutputSchema, resultBudget, artifact and UI projection are consistent.
- Session event, message history, resume/compact/replay do not lose the information needed for the next round of the model.
- tests cover success paths and critical failure paths; unverifiable cross-platform behavior is written in residual risks.

## Official CUA provider spelling alias

Official CUA's model-visible tool names are only allowed to use the canonical server section.
`mcp__computer-use__*`. When the model accidentally rewrites hyphens into underscores, it can only be given after the following conditions are met at the same time.
`ToolEntry` adds one-way runtime alias `mcp__computer_use__*`:

- descriptor comes from the official `pixcode-cua` server that has passed Host authority verification;
- The server name is exactly equal to the official canonical name, and provenance cannot be deduced from the tool name;
- alias does not enter `ToolRegistry.toContracts()`, provider request, system prompt, manifest
  or persistence events;
- After the executor hits alias, it must first restore `entry.metadata.name`, and then enter permission, hook,
  scheduler, event, history and MCP dispatch;
- Alias ​​that conflict with any registered canonical tool or other alias must be rejected and cannot be silently overridden.

Extension of this compatibility to global hyphen/underscore normalization is prohibited. Even if the third-party server uses the same display name,
Nor does it get official CUA aliases, not-ready retry, or other trusted-origin behavior.

## Todo103: Off-Peak tool integration

Host's current View/grayscale is controlled by policy or creation parameters. OffPeakPort injection is selected by default. The tool is generated by Host.
Complete ModelSelection. CLI retains the anti-recursion mark/denylist of idle turns, and restores completion, rejection, queuing, and error throwing.
Previously activeOffPeakTaskId; continue to pass sharedContextRefs and current modelExecution without restoring the old
turnRuntimeModel/overlay/model restoration interface. For the complete link, see the repository root `docs/off-peak-task/tech-design.md` §4.7.

## Todo104: Unify model media capability fields

Model data contracts are unified into inputFormat/outputFormat and supportsText/Image/Video/Audio/Pdf.
Read PDF capability reading, current turn tool capability projection, media filtering, compact and Adapter request projection at the same time
Consumes this shared contract; does not change Read input/output, permissions, IO ports, PDF/Image independent capability gates, and result budgets.
Name adjustment does not modify the actual SDK body, tool schema or persistent tool messages; desktop continuous and mobile phones
replayable maintains the original delivery link. Verification includes protocol candidate strict verification, Read PDF executor, media request and
Cold recovery/compact related use cases cannot be judged based on the settings page display alone.

### Midway source presentation (2026-09-11)

The source rendering of SendMessage / RespondToCoordinator follows `../loop/turn-steering.md`: Update coordinator recognition prompts, retain historical prefixes compatible with existing reply/continue work contracts. Parameters, permissions, execution targets, background batch and visibility boundaries are not extended; the child does not get SendMessage, and the parent peer's reply target comes from the bound agent-id. Verification tool description, true parent-child runtime requests, cold recovery, and BG25/O18/O19 fixture.

### 2026-09-18 ToolSearch E2E completed

Extended testing and documentation only: real entry → search execution → final HTTP body → compact/fork/first request after restart; includes shutdown request to verify downgrade and recovery. Product schema, permissions, SQLite, and App protocols remain unchanged. For the acceptance scenario, see the TS sub-scenario of the root directory conversation-session coverage matrix.

### 2026-09-18 ToolSearch E2E officially admitted

This and the previous 8 specs (29 items) have been confirmed as regular by the user, and the case-local fixture has become the actual model response source.
The original request phase, cancellation barriers, and product assertions remain unchanged. Only tests and documentation will be modified; no production interfaces will be added or modified.
Database,protocol. The official path and running evidence can be found in the root directory coverage matrix, and Docker access is recorded separately.

## CreateWorkflow revised the resumption of the session without confirmation (2026-09-13)

```text
User release CreateWorkflow/hub direct start -> runId
  -> PermissionService.grantWorkflowLineage(runId, resume_from?) (Pure memory, same life as session)
Model CreateWorkflow{resume_from}
  -> checkAlwaysAsk: block branch -> session rules -> lineage hit allow -> otherwise ask
User Cancel (initiator user) -> revokeWorkflowLineage(runId) revokes the entire lineage
```

Only the permission determination, two seedings, and one revoking are changed; there are no changes to the tool schema, output, events, UI projection, and server-side revision gate.
ResumeWorkflowRun / resume The heavy arm does not sow. For the decision record, please see the warehouse root `docs/dynamic-workflow/launch.md`. Postscript 2026-09-13.

## GetWorkflowRun status section (2026-09-17)

```text
dwf_event / dwf_node / dwf_actor
  -> bootstrap roster (stage/roster/health, derived when read)
  -> DynamicWorkflowRunDetail{phases?, subagents, health, logTail[].at?}
  -> core handler: Date.now() once -> generatedAt; moved field by field -> summary (deterministic assembly)
  -> runtimeOutputSchema(strict, phases ≤ 32 / subagents ≤ 64 + subagentsTruncated)
  -> formatModelContent (pure function (output) => text, see docs/dynamic-workflow/launch.md for block order)
  -> createToolResultDisplay -> get_workflow_run card (contracts + packages/shared strict on both sides)
```

Output new `summary`, `generatedAt`, `phases?`, `subagents`, `subagentsTruncated?`, `health`,
`logTail[]` has one more optional `at`; zero changes to input, permission, predicate, resultBudget, and artifact strategies.
`generatedAt` is necessary: ​​`ToolEntry.formatModelContent` only accepts one parameter `output`, and all
"How long ago" can only be calculated for a reading that crosses the boundary with the output, otherwise the formatter will not be measurable and the two ages in the same output will not be comparable.
The members and enumerations of the display schema on both sides must be synchronized. **The cost of synchronization failure has been underestimated in this document**: Before 2026-09-21,
The renderer rejects the entire frame, the recovery ladder retries on the same content, and the session stops at `fault.subscription.recoveryFailed` and never
Self-healing - not "the tool card degrades into text". Since 2026-09-21 v4 envelopes are carried with `.optional().catch(undefined)`
display, unreadable payloads are discarded, frames are delivered as usual, and "degenerate into text" is truly established (`docs/v4-refactor/10-protocol-spec.md`
§4.4.5). But the cover only protects clients with the fix: for clients released earlier, the entire frame is still rejected, so **look at the image before adding fields**
This rule remains unchanged.
For the decision and block order, see "`GetWorkflowRun`" and "Their cards" in the repository root `docs/dynamic-workflow/launch.md`.

## workflow No confirmation required for writing to the draft directory (2026-09-18)

```text
executor(permission-flow/permission-input-recheck)
  -> PermissionContext{workingDirectory}
  -> checkPermission: disallowed -> project deny/ask -> plan -> project allow
     -> WebFetch Pre-Approval -> **Draft Pre-Approval** (Edit/Write, isWorkflowDraftPath)
     -> allowedTools -> mode defaults
```

Edit/Write's `file_path` falls within `<cwd>/.pixcode/workflow-drafts/` after parsing, which means allow.
ruleId `tool.workflowDraft.preapproved`; determined in `permission/workflow-draft-path.ts`, pure path comparison,
Don't touch the file system. Although ApplyPatch has the same permission name as `edit`, the input is `patch_text`, which is not listed in it.
The ranking is the same as WebFetch pre-approval: it cannot beat the project deny/ask, nor can it beat the plan (plan still blocks all writes);
It does not take effect when the context does not have `workingDirectory`. Zero changes to tool schema, output, events, and UI projection.
After merging with Guarded, both the first judgment and Hook rewriting and re-judgment use the cwd in the existing execution context, retaining draft pre-approval and Guarded snapshot semantics.
For the decision record, see the repository root `docs/dynamic-workflow/launch.md` "Script files" → "Editing a draft needs no approval".

### Execution point symbolic link protection for draft writing (ZP-20261110-04, 2026-11-16)

Confirmation-free judgment only compares path strings. If `<cwd>/.pixcode` or `<cwd>/.pixcode/workflow-drafts` is a symbolic link (e.g. project
Submitted link within), writes on the string in the draft directory will fall outside the project, overwriting the user-level configuration (user-level `SessionStart`
The command Hook can then be executed). Permission determination remains unchanged with synchronous pure functions, and protection is placed at the execution point of actual writing:

```text
Write/Edit (handler, target string falls within <cwd>/.pixcode/workflow-drafts/)
  -> FileSystemPort.writeTextFile({ symlinkFreeBase: <cwd>, ... })
  -> fs adapter: before creating the parent directory and before atomic writing, lstat twice from the bottom of <cwd> to the target itself (inclusive)
       Any level is a symbolic link -> SymlinkWriteRefusedError, no directory is created, no writing is done
```

- The base directory `<cwd>` itself and above are not verified: the project root is legitimately accessible via links.
- A rejected write is not acknowledged: it is not a legal draft write. The permission layer is still judged as confirmation-free according to the string, and the write fails at the execution point.
- Residual window: There is still a very short interval between two verifications and `rename`, and Node cannot be closed without providing `openat`. The attacker needs to be within this interval
  Replace the directory link and be able to write to the project directory. This residual risk is documented here without additional timeout or retry logic.
- Uncovered: writing to normal (non-draft) paths is still performed with the existing confirmation window. There are also internal work orders for similar writing points and related product decisions.

## Script file source and working copy (2026-09-18)

```text
contracts/tools/{create,amend,save}-workflow.ts、eval-workflow-snippet.ts
  -> entry.validateInput (source constraints on model input parameters: exactly one Create/Save/Eval, at most one Amend)
  -> entry.resolveInput (the only disk read: read path file / write saved working copy)
  -> PreToolUse hook + project permission rules -> Permission event payload -> prepareApproval
  -> handler (inline source writes draft before reading compiled result) -> scriptPath of port.submit / port.amend
  -> Model response (diagnostic file line prefix + "Go edit that file" NOTE)
```

Add a file source to each of the four tools, give exactly one (`AmendWorkflow` exception: at most one, if neither is given, the predecessor will be used.
Script, see next section): `CreateWorkflow.path` (plus the top-level
`args`), `AmendWorkflow.path`, `SaveWorkflow.script_path` (not called `path` because that is already the tool
Parsing the backfill drop point), `EvalWorkflowSnippet.path`. Source constraints live in `validateInput` instead of schema: normalization
After that, it is legal to execute `script` and the source field at the same time. Backfilled `script_line_offset` with
`saved.draft` does not enter the model's JSON schema (same as `AmendWorkflow.predecessor`).

Write a working copy each from inline and saved sources to `<cwd>/.pixcode/workflow-drafts/` (`handlers/workflow-drafts.ts`,
Try your best, if you fail, there will be no path); the source of `path` is not written. The absolute path follows the `scriptPath` of `submit` / `amend`
`run-launched`, the model surface displays the relative writing method of the workspace (`handlers/workflow-script-path.ts`). diagnostic
`{path}:L{line}:C{col}` press **file line** (add `script_line_offset`), and the `diagnostics` array in the output is the same as
The display payload is still in text rows - the transcription side displays the text. The `path` of `AmendWorkflow` is submitted before any window is passed
The optional member `getScript` of the port is bytes (the same member read by the script used in the next section), unchanged and not changed at the same time.
`max_concurrency` / `subagent_model` is `workflow_script_unchanged` (Error code 24). Zero changes to UI/V4 projections, events and output shapes.
Decision records can be found in the repository root `docs/dynamic-workflow/launch.md` "Script files".

**The inline draft is recorded as a file written by the model**: After the handler of `CreateWorkflow` / `AmendWorkflow` writes the inline draft,
`handlers/workflow-draft-read-state.ts` uses `fileSystemPort.stat` to get mtime/size, go to
`context.readFileState` records a complete view with the same shape as `Write`, and falls into it through `recordReadFileStateMetadata`
tool part metadata (`PersistedReadFileStateTool` added `CreateWorkflow` / `AmendWorkflow`,
`read-file-state-hydrator.ts` is resumed on resume). So the `Edit` required by NOTE does not need to be `Read` first
Go through the script you just wrote for the model. Only remember the bytes written by the model during this call: saved copy, use the precursor script
New drafts of (`predecessor.script_inherited`), hub direct launches, and GUI settings revisions are not remembered. stale verification remains the same
(After external changes, mtime advances and is `STALE_FILE`); if stat fails, it will not be remembered (best effort). Tool schema, output, events,
Zero changes to UI projection.

## AmendWorkflow can omit scripts (2026-09-18)

```text
Model AmendWorkflow{run_id, max_concurrency?, subagent_model?, name?} (neither `script` nor `path` is included)
  -> resolveInput: port.getTask (predecessor fact + scriptPath) + port.getScript (journal's script_text)
  -> Backfill script, predecessor.script_inherited = true (predecessor unconditional coverage, model forgery is invalid)
  -> The predecessor script file still has this byte at this time -> Backfill path (new run continues to remember it); otherwise path is absent
  -> PreToolUse/Permission Rules/prepareApproval (compile the backfill script, and the confirmation window draws pictures as usual)/handler
  -> handler:path writes a new draft according to the inline script in its absence
  -> port.amend{scriptText, scriptPath} (port always receives scripts, inheritance only occurs at the tool layer)
```

Input: The three sources of script are `path` / `script` /, none of them are given (`validateInput` only rejects "both"; normalization is in
`handlers/amend-workflow-source.ts`, the normalization of the entire input parameters is in `handlers/amend-workflow-resolve.ts`).
`script` is optional in both the model JSON schema and the runtime schema (the rewritten secondary verification button of hook
Model original shape); `predecessor` has one more `script_inherited?: true`. Add optional read-only member to port
`getScript(runId)`, not `getTask` Snapshot: Snapshot is polled by the background tracker, and script is the largest string on the port.
Failures occur before the confirmation window: the precursor does not have an archive script, the host has no port, or the port does not have `getScript` →
`workflow_amend_script_unavailable` (error code 26, resolveInput, earlier than hook); the inherited script is under the current facade
Cannot edit → The first sentence of diagnosis indicates that the script is inherited from the predecessor. The diagnosis line and NOTE are written as file coordinates according to the "script file source"
(The handler will return the diagnosis after prepareApproval is released). GUI "configuration" (amendWorkflowRunSettings of runtime)
Follow the same rules and code (`resolveKeptScriptFile`) for the new run script file. Output shape, display kind, permission determination (owner rules remain unchanged), events and v4 protocol
Zero changes; the UI only adds one sentence in the lineage line "the script remains unchanged" (the original input parameters of the chat card reading model `script` and `path` are **at the same time** absent - `path`
The revision does not contain `script`, but it is a modified script; the confirmation window reads the backfilled flag). See "Keeping the predecessor's script" in the repository root `docs/dynamic-workflow/launch.md` for the decision.

## AmendWorkflow only changes concurrency and takes effect locally (2026-09-19)

```text
Model AmendWorkflow{run_id, max_concurrency} (neither script / path / subagent_model / name)
  -> resolveInput: port.getTask (predecessor fact + state) + resolveAmendMaxConcurrency (tristate → number or null)
     -> "Nothing has changed except concurrency" and run is still alive ⇒ It is judged as in-place concurrency adjustment: do not read getScript, do not inherit the script
     -> Same value ⇒ unchanged (structured failure, earlier than hook and confirmation window, current upper bound specified in rejection)
  -> PreToolUse / permission rules (the owner rule has not been changed at all; this path does not enter the confirmation window: there is no script to show)
  -> prepareApproval: No compilation, no ask, the gate will release it directly
  -> handler: port.retuneConcurrency({ runId, maxConcurrency })
     -> ok ⇒ response names the run id and the new upper bound; does not enter the background tracker (run is already in it)
     -> unchanged ⇒ structuring failed
     -> not_live (settled/not in the process/pending but the engine has not been built yet)
        ⇒ This session’s own run falls back to the real amend (getScript + compile is only performed at this time, and the script/edit is missing, so I can’t press amend
          own rejection return); a run that does not satisfy the owner predicate is rejected: settled is workflow_run_settled(28),
          Never held it is workflow_run_not_retunable (29) - not a single window has popped up on this path,
          You cannot turn "nothing approved" into "start another run"
```

Input: `AmendWorkflow`'s schema has zero changes - in-place routing is a determination of the input parameter shape, not a new field. New port
`retuneConcurrency({ runId, maxConcurrency: number | null })`
(`interfaces/dynamic-workflow-run.port.ts`), answer
`{ok:true, maxConcurrency, previous, ceiling} | {ok:false, reason:"not_live"|"unchanged", current?}`：
`null` is the upper limit of the local machine, and the port answer is the number that actually takes effect (has been clamped into `[1, ceiling]`); `ceiling` allows the caller to
Can say "the upper limit has been cancelled" instead of reporting a number, `previous` is the event log and the left side of the setting wheel `{from,to}`, `current` lets
`unchanged` points to the current upper bound. The GUI's `amendWorkflowRunSettings` (runtime method) is the second caller, and the tool
Share the same three-state analysis and the same route. "Alive" is determined by the run service: it has to hold the live entry of this run, and the control surface
The engine has been tied up - pending but the engine has not yet been built. Run will answer `not_live` on the spot, no buffering, no wait, this is why the elastic layer only exists in
The reason why `running` says "valid in place". The old host without `retuneConcurrency` on the port does not have this path, and the call is completed as it is.
Today's revision. Before going back to revision, I will read the run again (the copy of `predecessor` in my hand still says "running"). I just want to let it go.
Ask about a predicate - `isAmendWorkflowOwnedPredecessor` in the contract, which is the same function as the permission service owner rule.
`workflow_retune_unchanged` (27), `workflow_run_settled` (28) and `workflow_run_not_retunable` (29)
These are the three rejections of this route. The code table is `AMEND_WORKFLOW_ERROR_CODE` in `handlers/amend-workflow-source.ts`.
Don't even move. The same value will be closed in resolveInput first (when the ceiling can be read), and the port will answer if the ceiling cannot be read.

Engine and journal: `setMaxConcurrency(n)` writes caps, `updateRunCaps` and
`run-caps-changed` event, when raising the upper bound, an extra pump is scheduled; `dwf_run.caps_max_concurrency` therefore has
The second writer, and resume still reads this line, so the adjusted upper bound can survive across restarts. No migration. driver side each
run has one more seat gate: when the upper bound is lowered, the extra sub-agent stops at the model request for the next turn step (follows the existing
`model_request_queued` → `waiting(slot)`), model requests issued within the tool never stop.

Events and v4 protocols: Added `run-caps-changed`. `eventType` is originally an open string, the default branch of reducer
Only the water level is raised, so the bonus is backwards compatible with old clients (not the same as the closed set bonus). The shared reducer is the same as `run-started`
A rule moves `concurrency.limit` and `concurrencyCeiling`, CLI adds `concurrencyCeiling` when casting load
(Same place as `run-started`).

UI/V4 projection: The event log has one more line "Concurrency upper limit 8 → 2"; the concurrent chip does not change (originally `min(cap, limit)`). set wheel
`amend.predecessorRunId` is changed to optional. Its absence means "effective in place". Only one line is drawn in this round and no run card is drawn (the card is initiated in run
It already exists, and drawing another one will read it as the second run); documented skew: this field is required on the old desktop, and if parse fails on that line, the entire line will be
Discard (same file as `scope` / `path`). The "Configuration" pop-up layer only changes when run is running (`running`) and only changes concurrency.
"Apply to the current run immediately, and will not start a new run." - `pending` still says the same thing, because its engine may not have been built yet,
At that time, this revision will still be completed as a real revision.

Output: `{ok:true, response, diagnostics: [], retuned:{runId,maxConcurrency,previous,ceiling}}`
——There is no `status:"backgrounded"`, no `backgroundTaskId`, and no display load (this path does not compile).
`retuned` is an explicit decision block ("ok and no status" has other origins in this tool), only within the process: the protocol
`toolOutputSchema` only takes text / display / truncated. So the only thing that can pass v4 is the response sentence**,
The desktop tool line is drawn according to the shape of it and the input parameter. Changing the word is equivalent to changing the UI. Each of the two upper bounds has a word-for-word test.
Not adding new protocol fields is intentional: the three display schemas of `create_workflow` are all frozen field sets of `.strict()`.
One more key will cause the old end to discard the entire tool result; and adding a display kind will cause the version-locked mobile phone package to directly fail to parse.
(The two risks have been limited to "This card has no load" on clients with fixes since 2026-09-21; clients released earlier will still
The entire frame is rejected, so this decision remains unchanged. )

Test: `dynamic-workflow/tests/engine/engine-retune-concurrency.test.ts` with
`dynamic-workflow-runtime/tests/control.test.ts` (setter is bound to the control plane),
`bootstrap/tests/workflow-seat-gate.test.ts`, `workflow-driver-seat-gate.test.ts`,
`workflow-run-control.test.ts` (stop / unstop / abort back to working / I have not seen the settlement at the beginning is no operation /
Tool requests do not park / deadlock / ensureSession window), `bootstrap/tests/dynamic-workflow-run-service.test.ts`
Three responses of `retuneConcurrency` (including `null` falling to the upper limit, out of bounds clamp, pending no engine response `not_live`),
`core/tests/amend-workflow-permission.test.ts` (routing, three rejections, two verbatim replies) and
`dynamic-workflow-run-settings.test.ts` (same route on GUI side),
`packages/shared/test/pixcodeProtocol.test.ts` and `run-caps-changed` of reducer use case,
`packages/ui/test/createWorkflowToolCallBlock.test.ts`, `workflowTurnDigests.test.ts`,
`workflowRunSidePane.test.ts`, `workflowRunSettingsPopover.test.ts` (tool line, no card, pop-up layer language). Decisions are made in the repository root `docs/dynamic-workflow/concurrency.md` "Retuning a live run" and
`docs/dynamic-workflow/launch.md`「Changing only the parallelism of a live run」.

## Full access to the approval box (Todo158, implementation contract)

V4 ordinary main task approval can declare fullAccess: the same resolveInteraction first obtains the broker's response right,
Atomicly saves the task permissions and permissions of the unexecuted queue before allowing the current tool. Runtime, Composer,
Each queue retains the Plan; the project ruleset/default, other tasks, user Q&A and independent workflow confirmation remain unchanged.
The new projection declares the autonomous mode option; the authorization target writes the current session, queue, and receipt with the same transaction. Autonomous or full access returns the existing `resolveInteraction.resolvedBy` result when the actual submission succeeds; a miss still succeeds idempotently but without authorization proof. The app updates the initiating project's new session permission preferences accordingly. Failure to read project ownership does not block approval. If the same interaction has saved another mode, the structured reason code of the failure receipt indicates that the mode has been submitted, and the UI only allows explicit retries in this mode; the failure receipt itself does not update Recent.
Full commit, failure recovery, compatibility and PA158 regression list see root directory
`docs/working-memory/provider-refactor/steps/todo-158-permission-dialog-full-access-and-queued-mode.md`.
A child agent requesting exposure through a parent task does not mean that the parent runtime owns the child runtime; this option must not be served without full capability.

### Todo158 failed closing and recovery repair (CR-01 / CR-02)

```text
Each fullAccess attempt → broker creates this failure notification
  Success → registry generates V4 answer → release original tool
  Failure → clear this wait and notify the waiting legacy response/timeout → close according to the original semantics
  Retry → Create a new independent wait; it cannot be released in advance while it is still being submitted.
Task recovery → Read the optional receipt tag → Restore the tag only after the verification is successful and the session is the same
  Invalid/unknown extension field → clear old marks, record diagnosis and continue recovery; authorization retry is still strictly verified
```

The Broker still has answer contention, and the Runtime still has permissions and recovery; no changes to protocols, queued transactions, or desktop continuous/mobile replayable boundaries. Regression coverage legacy resolve/reject arrival before and after failure, submission/projection failure, retry, cancellation and production runtime recovery of valid/invalid/future receipts.

## The durationMs of the completion notification is changed to the lineage activity duration (2026-09-21)

```text
dwf_event (run-started + the last event in each life)
  -> adapters listRunLifeSpans (host reading surface, single SQL, unknown payload)
  -> bootstrap runLineageActiveMs (hop-by-hop summation along resumedFrom, bounded + anti-loop)
  -> snapshotOf final state branch -> DynamicWorkflowRunSnapshot.activeDurationMs
  -> core workflowNotificationDurationMs: max(this world completedAt − startedAt, activeDurationMs)
  -> workflowNotification.durationMs -> Complete the card "time" grid
```

Only the **access caliber** of `durationMs` is changed: schema, field name, boundary and three-state carrying rules have zero changes, and the old load and no
Ports of `activeDurationMs` (engine memory journal, test doubles) work as-is for this lifetime. The reason for the change in caliber is
Resume and revision each restart the in-process clock once, and the tokens of the same card are for the entire lineage - a four-hour run revision.
Then it will report 12 seconds. See the root directory for the floor of criteria and "life duration"
"How long it took" in `docs/dynamic-workflow/transcript-and-notifications.md`.

`listRunLifeSpans` does not enter the engine's `JournalStorePort` (the engine does not read the duration), the same as the `listRuns` family
Access is detected based on capabilities, and **independent detection** is not incorporated into the four items of `supportsRunIntrospection` - without it, only the duration will be returned
At this time, the availability of `GetWorkflowRun` should not be linked.

## Description shortening and skill gate of workflow creation tools (2026-09-21)

```text
Model CreateWorkflow{script|path} / AmendWorkflow{path|script} / SaveWorkflow / EvalWorkflowSnippet
  -> validateInput(unchanged)
  -> resolveInput: skill gate (handlers/workflow-skill-gate.ts)
       context.hasLoadedSkill("dynamic-workflows")
         = runtime scans provider visible history (agent/loaded-skills.ts): it is true only if there is a successfully completed Skill call
       No -> ToolHandlerFailure{errorCode 428} (earlier than hook and confirmation window; copywriting guide Skill tool and retry tool)
       Yes / Probe absent (session has no skillPort) -> legacy normalization
  Exceptions: CreateWorkflow only takes `saved`; AmendWorkflow has neither `path` nor `script`
```

The provider-visible descriptions of the four authoring tools received a few hundred tokens from each (`*-description.ts`) from a total of about 19,000 tokens.
The fields of the contract layer `.describe()` are synchronized into one sentence; facade statement (`FACADE_DTS`, about 4.4k tokens, previously in CreateWorkflow
and SaveWorkflow), writing rules, stages and naming rules, Amend’s cache and tri-state fields, Save’s file format and actual parameters
The scope of declaration and snippet facade are all moved into `packages/bundled-skills/skills/dynamic-workflows/SKILL.md` §16
"Tool reference", where facade is embedded verbatim in the `<!-- facade-dts:start/end -->` tag block, represented by
`bootstrap/tests/dynamic-workflow-skill.test.ts` is nailed to be equal to `FACADE_DTS` and the file does not exceed the Skill tool's
`MAX_SKILL_BYTES` (the complete example from §11 has therefore been moved to examples.md §5). The description leaves only what is needed to decide whether to "tune or not"
Tools: CreateWorkflow's roll call routing and three sources, AmendWorkflow's repair/expansion/change halfway through/only change settings, SaveWorkflow
It will never save automatically, and the four companies share "load the `dynamic-workflows` skill first, otherwise it will be rejected."

Added `ToolInputResolutionContext.hasLoadedSkill?` (core/tool/types.ts) → `ToolExecutorOptions` /
`ToolExecutorDeps` → call-runner's parsing context; runtime-tools.ts only injects probes when `deps.skillPort` is present,
Answer with `messageHistory.borrowReadOnlyRuntimeEntries()`. The criterion is based on history instead of session-level flags: compaction uses summary
After replacing the history, the skill text is no longer in the model context, and the door is closed again (the same semantics as Edit requires Read: after compact
readFileState only retains files that are returned to the model); resume / rewind reconstructs the history and reconstructs the answer, without a second set of hydration. Output shape, permission determination, event, v4
Zero protocol and UI changes. `DYNAMIC_WORKFLOW_SKILL_NAME` moved from bootstrap to contracts (core is shared with bootstrap).
Test: `core/tests/workflow-skill-gate.test.ts` (four companies × unloaded rejection / loaded release / no probe release + two exceptions),
`core/tests/loaded-skills.test.ts` (successful/unfinished/error/other skills/old `{name}` form/after compaction),
`core/tests/workflow-routing-hints.test.ts` (routing signal + character budget per family + no facade),
`core/tests/create-workflow-tool.test.ts` and `amend-workflow-permission.test.ts`, `saved-workflow-tools.test.ts`
The description of the nail is changed to refer to the skill. Decisions can be found in the repository root `docs/dynamic-workflow/authoring.md`「The authoring surface」→「The skill
gate" and `docs/dynamic-workflow/launch.md`"When the model may call it""What the model is told".

## Pipeline primitive channel/future of workflow facade (2026-09-22)

```text
Model CreateWorkflow / AmendWorkflow / SaveWorkflow / EvalWorkflowSnippet{script}
  -> Compile: FACADE_DTS one more stream (facade/dts-stream.ts: Channel<T> / channel() / future())
       The snippet facade is included (the snippet can rehearse the pure logic of the pipeline); SKILL.md §16.2 The mark block is re-embedded accordingly, and the tripwire pin is equal
  -> Analysis: channel/future has no site (same as log); `send` enters HEAP_MUTATORS (producer→consumer data edge);
       `future` enters the callback registry (once + entered, async body is strand); collectSitePhases(core) outputs site→phase name list
  -> lowering: channel<T>(n) -> __host.channel(n); future(f) -> __host.future(f)
  -> Compiled product CompiledDynamicWorkflowScript.sitePhases -> runWorkflowScript -> EngineConfig.sitePhases
       The engine gives lexical priority and dynamic coverage when casting instances (execution-engine.md "Identity: sites, ordinals, phases")
  -> Sandbox: The second stage of cell guidance (dynamic-workflow-runtime/src/child-cell-streams.ts) implements queues and futures;
       Stall detection: __checkStalled on setImmediate after each response - there is no in-flight request and it is not completed.
       error-complete (ChannelDeadlock roll call channel / ScriptStalled), run settlement errored instead of hanging forever
```

There are zero changes to the tool's schema, permissions, events, v4 protocol and UI; what has changed is the scripting language (facade) and sandbox accepted by the four creation tools.
form of failure. Decisions are made in the repository root `docs/dynamic-workflow/authoring.md` "Streams: `channel` and `future`", analyzer
See "Phases" and "Heap writes" in `packages/dynamic-workflow/docs/analysis.md`. test:
`dynamic-workflow/tests/streams.test.ts` (compilation/9001/dataside/strand/site stage table),
`tests/engine/site-phases.test.ts`, `dynamic-workflow-runtime/tests/streams.test.ts` (true sandbox: delivery,
FIFO wakeup, ChannelClosed, deadlock/stall, lexical stage end-to-end), `tests/facade-dts.test.ts` re-pinned.

## CUA App identity of node_repl tool card (2026-09-17)

After Computer Use is included in `node_repl`, the display of `mcp__node_repl__js` needs to additionally carry the identity of the target App.
Otherwise, the tool card can only display general icons. Links and criteria:

- The CUA branch of `createToolResultDisplay` is branched according to `readCuaToolName` (requires the tool name to contain `computer_use`),
  **Not true** for `mcp__node_repl__js`, don't try to reuse `kind: "cua"` by extending the regex: CUA is no longer
  Independent tools, `toolName`, `structuredContent`, `errorCode` and other fields have no counterparts in js results.
- Identity `node_repl_images` display optional `app: { appKey, displayName? }`. The display of
  `images` is therefore made optional: pure action cells don't take screenshots, but still need to project identities. The kind name is retained (renaming will cause
  The entire persisted row is stripped off by strict schema).
- Facts can only come from the host: node-repl-host's CUA bridge reads producer `_meta` from the broker response and writes
  `NodeReplRunResult.cuaApp`, and then from `toMcpRunResult` to `_meta["pixcode/nodeReplCuaApp"]`.
  The producer key sent by the sandbox writable channel must be deleted (`nodeRepl.setResponseMeta` /
  `nodeRepl.emitStructuredResult` is visible to the model on globals), and the processing is the same.
  `PIXCODE_MCP_BROWSER_SCREENSHOT_CONTENT_INDICES_META_KEY`.
- The three strict schemas must be in the same set: `toolResultDisplayPayloadSchema` of contracts, shared `toolResultDisplayPayloadSchema`
  `toolCallDisplaySchema`, and the release list of `toProtocolToolCallDisplay` (`node_repl_images`
  It is already in the list, so there is no need to change it when expanding the field).
- For the complete display contract, see `docs/cua/cua-tool-app-identity-summary.md` "Identity Source in the Node_repl Era".

## On-demand registration (onDemand) of dynamic workflow tool surface

Grayscale mode `onDemand` no longer collapses into `alwaysOn`: ten workflow tools (the same line as the Agent / Task description
CreateWorkflow) defer registration until the session actually uses them for the first time; `/workflow` catalog items, skills, automation page tabs and
The Resume entry is present in both modes. For decision-making and acceptance, see the repository root `docs/dynamic-workflow/launch.md`"On demand:
activation" (DWG-09 ~ DWG-13). link:

- **Protocol**: `dynamicWorkflowMode` is the same as `dynamicWorkflowEnabled` - shared
  `workspace/updateDynamicWorkflowPolicy`, `session/create`, `session/resume` (strict) and v4
  `createSession` payload (additive). `resolveDynamicWorkflowGate` of Host(`pixcodeAgentService`)
  Return mode instead of Boolean. The three creation paths are delivered from the same source through `resolveDynamicWorkflowSessionFlags`; only the old ones of Boolean are recognized.
  The CLI uses existing compat to omit retries and act as alwaysOn.
- **Protocol Server**: `appRuntimePreferences.dynamicWorkflowMode` coexists with Boolean; `createRecord` is
  `resolveDynamicWorkflowRuntimeGate` (dynamic-workflow-policy.ts) writes out two explicit booleans
  `runtimeConfig.dynamicWorkflowEnabled` / `dynamicWorkflowToolsOnDemand` (this parameter → workspace conclusion →
  Absent press alwaysOn).
- **core**: The activation state returns to runtime (`dynamicWorkflowToolsActivated`, which is true if onDemand is not born); two registration entrances
  Shared `resolveRuntimeDynamicWorkflowToolsIncluded(runtime)` reads `enabled ∧ (¬onDemand ∨ activated)`.
  `activateDynamicWorkflowTools` status of `runtime/methods/dynamic-workflow-activation.ts` →
  `refreshBranchAwareBuiltInTools` re-registers and clears cachedTools → drop `runtime/dynamic_workflow_activation`
  entry（contracts added `SESSION_ENTRY_DYNAMIC_WORKFLOW_ACTIVATION`; the first round of activation precedes the placement by
  `ensureSessionPersisted` (supplementary). Trigger: bootstrap `create-app.ts` builtin prompt resolver expansion
  `/workflow` (`resolvePixCodeBuiltinPromptCommandInvocation` brings back the command name), `trackResumedDynamicWorkflowRun`
  (GUI Resume), `amendWorkflowRunSettings` two ways (configuration), `startSavedWorkflowRun` (direct start),
  `restoreDynamicWorkflowActivationOnResume` of `resume.ts` (entry exists, or `/workflow` exists in persistence history
  User messages / Invocation of one of ten tools - `isDynamicWorkflowToolName` exported from tool/handlers). Only add but not subtract:
  Compaction and server-side flipping are not recycled.
- **Sub-session**: `subagent.ts` Folds the current activation status of the parent session into the sub-configuration (inactive → sub-on-demand and no entry; activated → sub-immediate)
  Registration); `script-workflow-child-runtime.ts` explicitly writes `dynamicWorkflowToolsOnDemand: false` to the actor.
- Zero changes to output shapes, permission determination, events, v4 projection and UI. Test: `core/tests/dynamic-workflow-activation.test.ts`,
  `core/tests/subagent-explore.test.ts` (two examples of onDemand), `bootstrap/tests/dynamic-workflow-policy.test.ts`
  (mode cache + derivation matrix), `bootstrap/tests/dynamic-workflow-on-demand.test.ts` (`/workflow` via input facade
  Activation), `bootstrap/tests/dynamic-workflow-skill.test.ts`, `bootstrap/tests/runtime-config.test.ts`,
  `packages/services/test/pixcodeAgentService.dynamicWorkflowPolicy.test.ts`.

## Adjust the subagent model and concurrency in the confirmation window (2026-09-22)

```text
resolveInput of CreateWorkflow / AmendWorkflow (when port is present)
  -> Input parameter backfill adjustable_settings{subagent_model: Is there a model directory, concurrency_ceiling?} (unconditional coverage, model forgery is invalid)
  -> PreToolUse / Permission Rules / prepareApproval / PermissionRequested event payload (this block in the confirmation window reads the parameters)
The user selects Allow after changing the value in the confirmation window / Always allow this session
  -> v4 resolveInteraction.answer{optionId, content{subagent_model?: string|null, max_concurrency?: number|null}}
  -> bootstrap interaction-broker: only read the content of the allow responses of the two tools, verify according to the contract schema, and discard redundant keys
  -> PermissionBrokerResult.inputAdjustments
  -> core permission-flow: adjust entry.applyInputAdjustments after authorization (including session confirmation-free) and before handler
     (The model is re-parsed through the directory, the upper bound is clamped into [1, ceiling], and null means the key is deleted; if it fails, the tool fails and nothing is started)
  -> ToolExecutionContext.inputAdjustments (valid value) -> handler first says "The user adjusted the settings in the confirmation window" in the response.
```

`adjustable_settings` goes through the **input parameter channel** instead of `create_workflow` display: the field set of display is frozen. One more key will make
The client that strictly parses it (chat card, legacy v3's lookup table by kind) discards the entire connected picture; the input channel is unavailable for all versions
schema. The model face JSON schema does not list it (same attitude as `predecessor` / `script_line_offset` / `saved.draft`),
Runtime strict schema makes it optional. The old agent does not backfill → the new client still draws the plain text condition line; the old client does not recognize it → ignore it.

Contract: `PermissionBrokerResult.inputAdjustments?` (contracts/interfaces/permission.port.ts),
`WorkflowSettingsAdjustmentSchema` and `WorkflowAdjustableSettingsSchema` (contracts/tools/workflow-settings.ts,
The runtime schema of the two tools extends it respectively); the answers on the bootstrap side are read in `pixcode-protocol/workflow-settings-answer.ts`;
core: `ToolEntry.applyInputAdjustments?`, `ToolExecutionContext.inputAdjustments?`, the application steps of executor are in
`tool/executor/permission-input-adjustments.ts`, both tools share `handlers/workflow-settings-adjustment.ts`.
Deny, Refine, PermissionRequest hook win, legacy v3, TUI / headless automatic release without adjustment. tool output shape,
Display kind, event, journal, v4 protocol schema has zero changes (`answer.content` is already `record<string, unknown>`).
For decision-making and copywriting, please see the repository root `docs/dynamic-workflow/launch.md` "Adjusting the settings in the window" and
`docs/dynamic-workflow/presentation.md` "The confirmation window".

## Standalone CLI’s `--workflow-mode` (2026-09-23)

TUI and headless (`--prompt`, `--target`) do not have Host to deliver grayscale mode, and instead use process parameters.
`--workflow-mode disabled|onDemand|alwaysOn` determines the registration interface of ten workflow tools, **default `disabled`**. decision-making and acceptance
Repository root `docs/dynamic-workflow/launch.md` "The standalone CLI: `--workflow-mode`" (DWG-14 ~ DWG-17), parameters
See `commands.md` for the contract. link:

- **CLI entry** (`cli/src/workflow-mode.ts`): `run.ts` parses and verifies the value and scope (`app-server`/`agent-server`
  (with subcommands that do not establish a session), `resolveWorkflowModeRuntimeConfig` folds mode into two explicit Boolean
  `dynamicWorkflowEnabled` / `dynamicWorkflowToolsOnDemand`, composed of `prompt-command.ts` and `tui-prompt-handler.ts`
  Write into each app’s `runtimeConfig`.
- **bootstrap/core zero changes**: All consequences of the two fields have been implemented on the server side of the protocol - registration gate
  `resolveRuntimeDynamicWorkflowToolsIncluded`, `Agent`/`Task` description line, `dynamic-workflows` skill elimination, builtin
  The resolver does not expand `/workflow` and activate onDemand (`/dwf resume` is activated by `trackResumedDynamicWorkflowRun`). core
  The polarity of "open in absence" remains unchanged, the standalone CLI just no longer makes fields absent.
- **Command surface**: command center's `workflowMode` relies on `disabled` to return local prompts to `/workflow` and `/dwf resume`;
  `listSlashCommandSuggestions` / `formatSlashCommandHelp` according to the same mode to remove `workflow`; headless
  `-p "/workflow …"` Report an error and exit 1 before building the app.
- Zero changes to tool schema, permissions, execution, events, v4 projection. Test: `cli/tests/workflow-mode-option.test.ts`,
  `cli/tests/headless-workflow-option.test.ts` (`-p`/`--target`, resume/continue, denylist, stdio isolation,
  Chinese and English help), and use cases that require workflow in `cli/tests/headless-workflow.test.ts` are changed to explicit `--workflow-mode alwaysOn`.
- Replaced the Boolean `--enable-workflow` of the staging synchronization (only headless, TUI is enabled by default): this parameter has been removed, and the passed-in parameter is unknown.

## ReplyToChannel (2026-09-23)

2026-10-21: The built-in exposure is suspended and will be re-provided by the plug-in later (the plug-in will not be implemented this time). Only comment the default registration and import,
Host sends wiring and model call prompts by default; retains handler, permission rules, CLI reply port, Host reverse request processing,
Remote relay protocol, shared schema, Bot sending implementation and corresponding tests.
The model context no longer injects tool names, sends refIds, queries by name, or removes duplicate instructions after calling them, and the original prompt source code remains as a comment.
The ordered position, display name and isCurrentBot of native mentions are still used to determine division of labor; canonical input and its persistence remain unchanged.
Ordinary final replies will continue to be sent back automatically. The MN-02/FN-01 combination E2E and window sending wiring use cases that rely on the default entry are temporarily skipped.
The original use cases and fixtures are kept intact and will be restored after the plug-in is connected; the independent implementation test continues to execute.
The following sending contract only describes the reserved implementation and does not mean that the current default product entrance is available.

The tool sends native mentions with the confirmed mention refId of the current task binding session, including the client's resume chat reference history target; does not accept group IDs, application IDs, or bare user IDs.
2026-10-08: Added mentionName (name, optional candidateRef), which allows the Host to query the true identity in the current authorization session.
Input schema/model tool schema/description → current execution input → existing reply port/protocol → Host query and review
→ delivery idempotent → strictly sent/failed/unknown/invalidated or needs_clarification results.
Names are queried by inclusion: the only candidate or the only complete name match will be sent directly, and other duplicate names, no results, and insufficient permissions will not be sent.
Keep multi-word names, and use commas/commas/line breaks to clearly separate multiple people; names cannot be separated by spaces alone. Host queries all names,
needs_clarification.unresolved returns all unresolved items (up to 50); the model only asks for these items and must not claim to have been sent.
Normal final replies do not automatically recognize @ text; the model only uses first-name lookups when explicitly requested by the user. Keep existing permissions, cancel,
Trace, tool result persistence and cross-end projection; candidate outputs are bounded, specific contracts can be found in the chapter mentioned by name in the root Bot spec.
input schema → executing canonical input identity → explicit reply port → authenticated Host → task channel binding / trusted mention resolution → Bot delivery owner → typed result.
botGroupSource only expresses a single input source and is not a prerequisite for calling; the Host's unique binding determines the group/topic, and the CLI does not select historical messages to serve as the current authorization.
Retain tool trace, cancellation, existing permission policies and result budget; they are network side effects, non-read-only, and non-destructive.
Ordinary final replies are still automatically sent by the Bot; they are only used when the user explicitly requests to send/mention, and the mention status cannot be restored by ordinary text.
The workspace and local/remote authentication are in the Host, and the group authorization and delivery idempotence are in the Bot; there is no new accepted queue.

## Agent official plug-in discovery and confirmation installation

`SearchPlugins` / `SuggestPluginInstall` injected via contracts -> Core handler -> PluginDiscoveryPort -> Bootstrap official directory/installation adapter; V4 pluginInstall-specific interaction is issued by CLI, and desktop/mobile responds through resolveInteraction. The UI only submits the selection, and the installation continues to reuse storage lock, built-in recovery, and User/Workspace enablement primitives. Whether the runtime opens these two tools to the model depends on the trusted attachment of this input; it is not inherited from SessionEntry or other subscriptions. The old subscription receives resolvable snapshots and increments; the confirmation command also verifies the connection capabilities. Explicitly confirming the contract within the tool bypasses repeated common pop-ups, but the project deny/ask and plan restrictions are retained; yolo must also click on the card, and the AskUserQuestion will never be automatically ended. SearchPlugins uses BM25 for official candidates, and ToolSearch maintains the original ordering. Both tools are deferred (`shouldDefer`) and loaded on demand via ToolSearch; Session-specific guidance does not inject plug-in recommendation prompts yet. After the card is actually written, request the same session safe reload: first download the result, empty the accepted work, and then replace it through the existing life cycle controller; the old tool result cannot mark the new instance as plug-in ready. The connection capability is verified round by round, and old connections will not receive pluginInstall frames. See docs/plugins/agent-plugin-discovery.md for details.

## The script names the model for each subagent (2026-09-26)

Persona can name the model on which the sub-agent runs: `agent(name, { model: "GLM-5.3-Flash" })`, or use the facade first
`model("…")` is declared as `ModelRef` and then one (routing) is selected at runtime. Decision-making and copywriting can be found at Warehouse Root
`docs/dynamic-workflow/authoring.md`「Choosing a model per subagent」、`docs/dynamic-workflow/launch.md`
"Models the script names", see `apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md` for priority
"Subagent sessions". link:

```text
Script agent(…, { model }) / model("x")
  -> Compilation: 9010 (analysis/actor-models.ts) requires the type of model to be ModelRef / string literal / literal union,
     Collect AnalyzeResult.modelReferences; lowering model("x") to "x"
  -> resolveInput(CreateWorkflow/AmendWorkflow): handlers/workflow-script-models.ts against ModelCatalogPort
     Parse each name -> input parameter `model_bindings` (name verbatim -> specification string; AmendWorkflow uses the binding of the predecessor snapshot with the same name)
  -> prepareApproval: If the name is not bound, the window will not be opened; the handler reports 9011 (file line), which cannot be programmed.
  -> The confirmation window does not list names one by one (the choice of the script is the decision of the author's model), only change the beginning of the model sentence to "Subagent runs by default in";
     Answer content There is no model_bindings, and the user cannot change the name binding in the window.
  -> port.submit / amend({ modelBindings: Record<name, ModelSelection> })
  -> run-launched.modelBindings (zero SQL, same as subagentModel) -> Entry/Snapshot/Details/GetWorkflowRun <script_models>
  -> Create a sub-agent session: resolveActorPersonaModel(persona.model, bindings) -> actorSelection of workflowActorModelPolicy
     (persona model > subagentModel of run > resume pin > parent session model) -> dwf_actor.resolved_model
  -> actor-created progress load derived `model`; ask's node-dispatched repeated birth fact engine with `actorPersonaModel`
     (name), host derived `actorModel` (canonical string) - cold playback origin
  -> shared reduction: WorkflowRunActor.model (two birth paths have the same workflowActorEntry, if it exceeds 256, the entire one is lost)
  -> UI: The subagent line of the run details spine is followed by the model name, tooltip and specification string (WorkflowRunPhaseList / WorkflowRunSpineParts)
```

- Contract: `WorkflowModelBindingsSchema` (contracts/tools/workflow-settings.ts, the runtime schemas of the two tools respectively collect it,
  Model surface JSON schema is not listed),
  `DynamicWorkflowRunSubmitRequest/AmendRequest.modelBindings`, `DynamicWorkflowRunSnapshot/Detail.modelBindings`,
  `GetWorkflowRunOutput.modelBindings`. The engine only remembers the name (`PersonaSpec.model`) and never interprets it; cached identity comparison does not include
  `model` (`personaIdentity` of engine/persona.ts).
- The remaining two startup parties: hub direct startup (`runtime/methods/dynamic-workflow-run-start.ts`, if it cannot be solved, it means `compile_failed`) and
  The GUI "configuration" (`dynamic-workflow-run-settings.ts`, inherits the binding of the snapshot, if it cannot be solved, it is `model_unavailable`) shares the same module.
- Compatible: the input channel has no schema, the old client ignores `model_bindings`; the actor of `workflowRuns` has one more optional `model`, which is not strict
  Object, the old client lost the key. Scripts written with `model:` on the old CLI get TypeScript's own errors (the old facade does not have this member).

## Typed blank and `FillWorkflowHole` (2026-09-28)

You can leave one script**typed holes**:`await hole<Plan>("Decide on grouping", `…${survey.slowest}…`)`. Running to this point, this branch stops,
The main agent writes a piece of code in the session to add it (the same call plus `async () => {…}` as the third argument), and that piece of code is in the lexical scope** where the blank ** is located.
Compile and run. For decision-making and copywriting, see the repository root `docs/dynamic-workflow/authoring.md`「Holes: `hole<T>()`」,
`docs/dynamic-workflow/launch.md` "The `FillWorkflowHole` tool", `docs/dynamic-workflow/transcript-and-notifications.md`
(`hole` notification), `docs/dynamic-workflow/presentation.md` "Holes on the timeline"; see the analysis rules
`packages/dynamic-workflow/docs/analysis.md` "Sites" (Hole sites); engine side view
`packages/dynamic-workflow/docs/execution-engine.md` "Holes". link:

```text
Script await hole<T>(name, prompt?)
  -> Compile: site id It's blank**name**key `hole#<8 bit hexadecimal>`(FNV-1a,analysis/hole-id.ts; and nesting depth
     Unrelated, two hit hash reports 9012); leave blank to add the site cast in the body**layer**prefix `<Should be left blank id>/…`(The outer counter cannot be seen inside the body,
     The remaining blank space in the body is recorded in the site table `fill` with its own name key and nested relationship), so completion** does not change any existing site id**,
     The id does not increase with the depth of Solitaire (reason for repair: `hole#1/hole#1/…` was spliced ​​layer by layer, and the protocol's 64-character upper limit was passed in eight or nine steps); 9012 (analysis/hole-sites.ts): Explicit type actual parameters, literal unique names
     (Same namespace as phase tag, ≤128), must await, not in array method callback, body is inline function literal and not quoted
     Binding declared after blanking; blanking itself is a stage (id = site id, name = blanking name)
  -> lowering: `__host.hole("hole#21b40fca", name, prompt, __src => eval(__src)[, async () => {…}])`;
     `LoweredWorkflow.holeBodies[siteId]` = the lowered text of the whitespace in the valid script `(async () => {…})`
  -> cell (runtime child-source): if the body is called directly, it will not go offline; if there is no body, check `__fills` first and then send request{type:"hole"}
     Stop this branch (sibling branches will still run, and the stagnation detection will not be triggered); respond to {code} and remember it in the blank space **directly eval** to get the closure
     Call again - the evaluator is rebuilt every time it is reached, and the blank space in the loop/helper gets the current round binding.
  -> Engine: hole(siteId, name, prompt) casts the serial number (does not drop the node line), covers the birth stage, records hole-reached, and stops by site;
     fillHole{siteId, code, script{text,hash}, askSpecs, sitePhases, phaseNames, holes?}: one synchronization step change
     Specification table/stage table (superset), journal.updateRunScript (script_text and script_hash are written together), note hole-filled,
     Remember the code, unlock the site and all are settled; not_waiting / settled are all no-op
  -> Notification: core runtime/methods/dynamic-workflow-run-progress.ts sent by hole-reached kind:"hole"
     (siteId / ordinal / name / type / prompt / draftPath / line / before / after / reachedAt), text
     `<workflow-hole>` block + next (read draft, write only statement, FillWorkflowHole)
  -> Model FillWorkflowHole{run_id, hole_id, script | path}
     handler (core handlers/fill-workflow-hole.ts): Skill gate -> Choose one of the two -> Write the **fill file** inline first
     `<cwd>/.pixcode/workflow-drafts/<slug>.<hole-slug>.dwf.ts` (cast -2/-3; path commit does not cast) ->
     `fill_unchanged` (path bytes equal to the last rejected attempt) -> Approval is based on the same predicate of "run window-free for this session"
     (hole.owned_by_this_session is backfilled by tool, model cannot claim) -> port.fillHole
  -> run service (bootstrap dynamic-workflow-run-fill.ts): read the script in the line -> leave the site table positioning blank ->
     spliceHoleBody (body as the last argument) -> compileOnce (diagnosis is assigned according to the placement point: in vivo -> fill file line, in vitro ->
     Draft line) -> checkSiteStability (old ids are all present, new ids are all prefixed, otherwise fill_ids_unstable, host failure)
     -> Engine fillHole -> Draft **in-place rewrite** to a valid script (scriptPath unchanged; only exception to "drafts are never overwritten")
  -> Tool output = CreateWorkflowOutput (display is a picture of a valid script; the card takes the latest display of run)
  -> Progress payload: hole-reached (host complement type / reachedAt), hole-filled (phaseNames + aligned holes subscript table)
     -> shared reduction workflowRuns[].holes / phaseHoles -> UI: blank station (dotted line light, type badge), waiting (warning ring),
     Completed header row + hover area, blank notification row three states, FillWorkflowHole tool row (CreateWorkflow renderer selects words based on tool name)
```

- Contract: `contracts/tools/fill-workflow-hole.ts` (`FILL_WORKFLOW_HOLE_TOOL_NAME`, input schema, output reuse
  `CreateWorkflowOutput`), port `fillHole?` and `FillWorkflowHoleResult` (`run_not_found` / `hole_not_waiting` /
  `compile_failed` / `fill_ids_unstable`, diagnostics with `inFill`), snapshot with `GetWorkflowRunOutput.holes?` (≤32,
  Same as `pendingQuestions` ("if nothing means absence"), `workflowNotification` added `kind:"hole"`, display added
  `holes?` and `fill?` on stages/steps - contracts and packages/shared mirrors must be synchronized (see above
  Lessons learned from the GetWorkflowRun entry).
- Engine: `WorkflowHostApi.hole`, events `hole-reached` / `hole-filled`, `run-launched.holes?`,
  `JournalStorePort.updateRunScript` (SQLite is subject to the same journal contract as the in-memory implementation, zero SQL migration: both columns are already there).
  Do not leave the node line blank: Resume replays the valid script. The completed blanks are run directly in the cell and no more requests are sent; it stops while waiting.
  For a stopped run, resume will be reached again and asked again.
- Permissions: The same rule as AmendWorkflow's "Run of this session is window-free"; the run of another session or the run stopped by the user opens a window and draws pictures in the window
  The completed draft lines (the new site is all ink, and the neighbors on both sides are 40% ghosted) list the newly added `world.run` commands in the body; the body that cannot be edited does not open the window.
- Compatible: old client loses keys on `workflowRuns[].holes` / `phaseHoles`; display uses v4 envelope catch (earlier
  Client entire frame rejected, same as GetWorkflowRun entry). Scripts written with `hole()` on the old CLI got TypeScript's own errors.
- Test: dynamic-workflow `tests/hole-sites.test.ts` + `tests/graphs/hole-*.ts` snapshot + `tests/lowering/holes.ts` +
  `tests/engine/engine-holes.test.ts`; runtime `tests/holes.test.ts` (the blank eval reads the previous const, loop-by-round binding,
  If an error is thrown, it will be rejected in the blank space, the entity will not pass the line, and the stop will not trigger the stagnation detection); contracts / core / bootstrap / shared / ui respective
  Use cases for handler, progress, reduction, and timeline models; desktop e2e use cases have been written but not yet run.

## Skill tool for `dynamic-workflows` relaxes the upper limit of text (2026-09-30)

The upper limit of `Skill` when loading `dynamic-workflows` is 200 000 bytes (`WORKFLOW_SKILL_MAX_BYTES`), and the remaining skills are still 100 000
(`MAX_SKILL_BYTES`), both in `core/src/tool/handlers/skill.ts`. Cause: This skill has been posted at 100 000 since 2026-09-22
On, every time you add a function, you have to delete the existing guidance first. Decisions and costs can be found in the repository root `docs/dynamic-workflow/authoring.md` "The skill".

- The criterion is the skill name in the request, which is the same name recognized by the skill gate (`workflow-skill-gate.ts` / `agent/loaded-skills.ts`);
  User or project skills with the same name will cover the built-in copy and also get the upper limit.
- The upper limit is selected by skill in the handler, and then passed to the adapter for truncation via `SkillLoadRequest.maxBytes`; the contract and adapter remain unchanged.
- Tool-level `maxOutputBytes` / `resultBudget` is static. Take the larger of the two and add the shell (`<skill_content>` tag,
  Base directory line) margin `SKILL_RESULT_WRAPPER_BYTES`, otherwise the text attached to the upper limit will be cut off from the tail by the result budget.
- Test: core `tests/skill-tool.test.ts` (the upper limit of the two skills passed to SkillPort and the tool budget are not less than the maximum upper limit plus margin);
  The byte assertions in bootstrap `tests/dynamic-workflow-skill.test.ts` look at new constants instead.

## Execution fallback Tool closing when there is no target (2026-10-09)

When execution-scoped models such as Highspeed fail after a full read-only tool has been accepted in the stream, tool settlement and fallback target
Whether it is available or not is two independent decisions, unified along the existing coordinator → executor → session store link closure:

```text
Complete tool_call → during-stream executor → provider/network failure
  → coordinator settlement (completed=true result; safe cancellation=cancellation; unknown=synthetic interrupted)
  → executor persists final state ToolPart + live provider history submits pairing call/result
  → target is available: switch the model to continue; if the tool results are submitted, the output-token continuation budget is reset
  → target is unavailable: retain the original provider error termination, do not request the model, and no longer publish tool_abandoned
```

The root cause is that the old fallback helper first parses the target and returns without a target, and the caller skips the general recovery in order to avoid repeatedly requesting the acceleration provider.
In the end, only `abandon()` is executed: the completed results are lost, the durable part stops in pending/running, and the cold recovery is used to rebuild the data that is different from the live history.
interrupted result. The repair does not change the tool schema, permissions, execution timing, protocol or UI; only the unique settlement owner that the tool calls
Complete persistence closure before deciding whether to proceed with the model request. Regression testing covers two tool states: completed/running, and only one model when there is no target.
Request, original error propagation, live/cold history consistency, and budget reset to create a new anchor through tool fallback after three output continuations.

### 2026-10-09 Bot collaboration context

The trusted Host's botGroupSource.botIdentity and mentionedBot are persisted throughout the input and model context.
The model only handles its own division of labor, and allows no tools and no visible replies when there is no @ and is irrelevant; native pointing to others is blocked by the Host and triggered.
The subsequent history is for background only. The sharing protocol follows the strict botGroupInputSourceSchema and does not add new tools or execution queues.

2026-10-09 Robot identity returns: Host native source → botGroupSource persistence → conversation-quotes
Model division of labor projection. Trusted mention adds isCurrentBot derived from botIdentity.openId comparison,
Distinguish the division of labor between robots with the same name; do not expose other target IDs, and do not modify the tool schema, send authorization, or CLI admission.

Identity positioning supplement: conversation-quotes maps original ordered text/mention nodes to model-specific ones one by one
Materials, retain the difference between hand-typed text and native mentions of the same name, and do not change the authorization boundaries of persistent text or sending refs.

2026-10-09 Provider boundary of subagent model: `subagent_model` and script `model` name resolution (core `model-reference.ts`)
No longer have the naked `modelId` fall onto an entry outside of the session provider - the naked name is only found under the current provider, not elsewhere.
`other_provider` business fails and lists the full name; there is only one way of writing the full name across providers, and the field descriptions of skills and two tools are the same as
`docs/dynamic-workflow/launch.md` and "`subagent_model`" are changed to: Never change the subagent to another one not named by the user.
on the provider's model. The reason is that the main agent chose the "lightweight" model according to the skill example and sent the sub-agent another bill. Directory None
`current` entries keep the old "if it's unique, take it, if it's multiple, it's ambiguous". The full name can still cross providers, so the permissions are added:
The last step of resolveInput of `AmendWorkflow` (after the binding table is settled) calculates `predecessor.introduces_providers`——
The provider we will use this time (normalized `subagent_model` and `model_bindings`) minus the session model and precursor `run-launched`
The provider used on the server is present only if it is not empty; the contract predicate `isAmendWorkflowOwnedPredecessor` will not run for this session if it is present.
No confirmation is required, the permission service is ask (`tool.alwaysAsk`) as usual, and Deny does not move forward. The choice of changing models with the provider and continuing to use the predecessor is still free.
Confirm; only change the concurrent in-place adjustment and `not_live` to fall back without introducing the model and will not be affected. CreateWorkflow always opens the window and remains unchanged.
The schema only has this backfill key (the model surface JSON schema is not listed, and the call with `predecessor` is still rejected during verification); the event and
The UI remains unchanged, the desktop only reads `status` / `name` from the predecessor block, old clients are not affected by the new keys.

## Plug-in usage attribution

ToolEntry's MCP pluginId is captured when performing admission, passed along tool success/failure events, V4 tool.lifecycle, and existing agent_step. Keep the original Skill field compatible; leave the ordinary MCP and unknown attribution blank, do not parse from the name, and do not copy execution events. Only adds optional metadata and does not change tool execution, permissions, storage and continuous/replayable delivery.

## UI plug-in background is created for the first time

After successful MCP UI tool results are submitted along the existing V4 projection, the local desktop host is notified with `v4/plugin-ui/tool-result`,
Does not rely on conversation subscriptions or tool card mounting. Reuse verified display.ui and projected input; fail, cancel,
MCP isError and history hydration do not trigger creation. Tool execution, permissions, raw results, and persistence remain unchanged;
Mobile replayable does not consume creation side effects. The test covers real-time results without subscription, repeated events, historical recovery, background page creation and return reuse.
See the root directory `docs/plugin-ui-background-execution.md` for host execution/preservation rules.

### Document plug-in multi-window view repair (2026-10-16)

MCP app-only report_view adds optional viewId, release_view releases the specified window; model get_view optional viewId, defaults and returns ambiguity and list when there are multiple reporting windows. The status only belongs to the DocumentOwner, and the view of other windows is not determined by the page; the default viewId of the old client still uses the legacy slot. show_in_viewer maintains dedicated surface routing and explicit tool description. Importing is still an app-only workspace side effect; serial admission, 10-minute inactivity expiration, and partial file cleaning are returned to the importer, and completed copies are not cleaned. Multi-window regression overriding schema to real MCP/AppBridge.

## Session is closed as a whole (2026-10-28)

Single task stop/restart → App.close → Each affiliated runner closes access, cancels and waits for actual execution and cleanup → releases resources.
Agent/SendMessage/old Workflow/dynamic workflow all retain the tool schema, permissions and historical display, and the background only breaks away from turn.
Cancellation results are returned along existing tool/task events and persistence chains; registry terminal cannot be used to replace resource release completion.
For details, see ../session-runtime-lifecycle.md "Close all related tasks"; desktop and mobile phones reuse the same backend fact, without schema migration.

### Session closed execution and resource boundaries

The execution results of Agent/Workflow are not overwritten by release exceptions such as browsers. The owner holds the unreleased child,
It is automatically released after the normal background work is completed, and the active shutdown is canceled and waited; the final shutdown is based on the current resource release results and does not replay the model execution.
The MCP call is canceled and returned to the session, and the physical shared connection is returned to the pool; for details, see [Lifecycle](../session-runtime-lifecycle.md#close-contract-closing-review-revision).

### Draft MCP UI session cleanup

V4 `deleteSession` reuses the unified life cycle owner of `closeSessionRuntime`: first notify to delete and remove the running instance, then cancel the UI tool call of the session, revoke the instance credentials and App tool registration, wait for the session prefixed resource to be unsubscribed and then close the App. Asynchronous unsubscription initiated by instance cannot replace this waiting, otherwise multi-server unsubscription will compete with pool lease release. Shared MCP connections cannot be relied upon to exit cleanup; other sessions can continue to hold the same connection. Regression in call and shared connection isolation in `v4-cold-resume.test.ts` override removal.

### Browser close routing fix (2026-10-29)

Browser js → BrowserControlPort → protocol broker registers the verified route → Host/Main execution.
Close/end/cancel the use of original control resource routing and no longer rely on active sessions; close waiting for real results and propagation failure.
Maintain tool schema, permissions, session identities, main tab retention, and subsession temporary tab policies; protocol-free and persistent migrations.

## Browser control scope life cycle

node_repl browser-client → protocol broker → existing browserExecute reverse protocol → Host → Main owner.
The backend that declares the controlScopes capability establishes instance-level scope before first use, and the internal openScope/releaseScope is not exposed as a model tool.
The formats of business commands and model results remain unchanged; the scope access, closure barriers and retry contracts can be found in docs/session-task-restart.md.

If the admission of the Browser control scope fails, the next business request can be retried with the original ID; the unknown result retains the release responsibility.
Only clear failed flights. Closing takes priority over new admissions and does not automatically replay business commands. Host ambient without instance ID
Read-only list summarizes controlled pages routed by the same session; model execute, cancel, and release still strictly isolate instances.

### Installed by default and enabled in the current workspace

Recommended candidate → `install/workspace` confirmation card → Install in the same plug-in storage key and write the current workspace enablement → Verify valid enablement status → Existing safe reloading. Only enabled when installed, not explicitly disabled at user level and other workspace overrides. The old `install/user` confirmation cannot be upgraded; fails to pretend to be ready. Specifications can be found in docs/plugins/agent-plugin-discovery.md.

### Plug-in recommendation business highlights facts

Tool schema, permissions, results and V4 projection remain unchanged. v4-gateway additionally calls `PluginDiscoveryFactNormalizer` (conversation-telemetry-facts.ts) for each live event: `SearchPlugins` final state, `PluginInstallRequested`, `PluginInstallResolved`, and `SuggestPluginInstall` final state after user confirmation are each normalized into one `plugin.discovery` fact, with only phase, plugin_id, action, result, number of results, decision and time consumption, without query words, reasons or output text. Desktop Host single point reporting, see root docs/monitoring/plugin-lifecycle-telemetry.md "Agent Recommended Link".

### Plug-in recommended multi-language payload boundaries

Official Catalog → Shared Translation Table Cutter → Recommended Candidates → Installation Interaction → Shared Schema Validation → Persistence and V4 Projection. The name and description limit the number of languages, key/text length, and JSON UTF-8 bytes respectively; priority is given to retaining all supported interface languages ​​and default texts. The protocol adopts the same set of upper limits, and original fields exceeding the limits are not allowed to enter interactive events; confirmation, enablement, and automatic reload remain unchanged. See "Multi-language payload boundaries" in docs/plugins/agent-plugin-discovery.md.

### Draft MCP UI session cleanup

V4 `deleteSession` reuses the unified life cycle owner of `closeSessionRuntime`: first notify to delete and remove the running instance, then cancel the UI tool call of the session, revoke the instance credentials and App tool registration, wait for the session prefixed resource to be unsubscribed and then close the App. Asynchronous unsubscription initiated by instance cannot replace this waiting, otherwise multi-server unsubscription will compete with pool lease release. Shared MCP connections cannot be relied upon to exit cleanup; other sessions can continue to hold the same connection. Regression in call and shared connection isolation in `v4-cold-resume.test.ts` override removal.

### Agent workspace identity return (2026-10-26)

Bash returns resolvedCwd → parent runtime updates execution cwd → Agent inherits stable workspace identity and current execution cwd when creating child → SQLite retains the same workspace parent-child chain → directory owner verification and V4 cold subscription after restart. Verifies real cd, old child error cwd, cross-workspace rejection; does not change Bash's cd semantics or tool schema.

## MCP startup failure diagnosis (2026-10-30)

stdio stderr → adapter bounded buffering and desensitization → existing `McpServerStatus.error` → `mcp/list` → setting details.
Connection failures are appended with the most recent stderr after the transfer error, with ANSI stripped; HTTP/SSE does not append stdio information.
It is recommended that the interface processing only be based on the existing `failureKind` internationalization and not the error text; `tools/call`, tool results,
Permissions, retries and error classification remain unchanged. The display contract is rooted in `docs/settings-mcp-list.md`, and the CLI returns in
`packages/adapters/tests/mcp.test.ts`, App uses candidate E2E and does not resume business unit testing.

## MCP App authorization failure error type (2026-11-05)

`ToolExecutor.authorizeAppTool` is a plug-in tool call initiated by the host (`mcp/uiCallTool` and `plugins/mentionItems`)
Shared authorization chain: schema verification → PreToolUse hook → permission rules/approval. On failure, `CoreError` is thrown instead, and the stable type is retained.
The caller branches by `type` and does not read the error text:

| fail                                     | `type`                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------- |
| Input different object schema (including hook rewritten) | `invalid_input` |
| hook denies or asks to stop | `permission_denied` |
| Permission denial (deny rule, user denial) | `permission_denied` (inherit the executor's deny result type) |
| Others not released (cancellation, upgrade, rule loading failure, etc.) | The original type in the executor result (such as `tool_cancelled`, `permission_escalation`, `storage_error`) |

Link: Host call → session facade `callMcpToolForUi` → `authorizeAppTool` → Connection generation revalidation → `McpPort.callTool`.
The text of the error message remains unchanged; the protocol error of `mcp/uiCallTool` is added with `data.code` (uppercase CoreError code) according to the existing `toProtocolError` rule.
The page doesn't rely on it. Tool schema, permission determination, approval events, hooks, tools segment bytes and UI/V4 projection remain unchanged;
`plugins/mentionItems` maps `permission_denied` to `plugin_mention_tool_denied` (see [Plugin Compatibility](../plugin-compat.md#composer-mention-items)).
Regression: `packages/core/tests/app-tool-authorization.test.ts` (release, user rejection, deny rules, input does not conform to schema).

## Bash summary description (2026-11-04)

The optional input.description is entered into the UI via V4 input as it is; the execution summary displays non-empty descriptions first, and displays the command if missing. Independent rows, sub-items in groups and active group headers share the Execute renderer; after expansion, the summary continues to display a non-empty description, and the details retain the command and output; the permission details retain the actual command. Only modify the UI presentation, not the schema, execution, permissions, events or persistence. Acceptance See root docs/ui/tool-display-rendering.md for Bash call descriptions and browser grouping candidates.

## Bash hard timeout result (2026-11-12)

The first token is `sleep`. After the front-end Bash reaches the timeout budget (`status: "timed_out"`), the result seen by the model changes to the failure result form:
`Exit code 143`, `Command timed out after <duration>`, and collected output are joined sequentially with newlines, `is_error: true`, and no longer appends
`<error>Command was aborted before completion</error>`; user cancellation and interruption still have this mark. The duration is determined by the actual Bash projection
Format the timeout in milliseconds (round seconds if less than 1 minute, otherwise `Xm Ys` / `Xh Ym Zs` / `Xd Yh Zm`), the adapter's general timeout copy remains unchanged.
The output of failure results and hard timeout retains the blank lines at the beginning, and only removes the trailing blanks (for example, `Exit code 7\n\n\nboom`); the output of successful results still removes the blank lines at the beginning.
Only the visible text of the model is changed: the tool schema, `BashOutput` fields, events, UI and persistence structures remain unchanged; the sent history is not rewritten, only newly generated results use the new text.
For details, see 04-bash.md "Model result mapping rules".

## Instructions for changing directories in background Bash (2026-11-12)

If the command changes the directory (`cd` / `pushd` / `popd` / `chdir`) in Bash to the background (explicit background and timeout to background), add a newline at the end of the background copy
`Session cwd remains <cwd>; directory changes made by the backgrounded command do not apply to subsequent commands.`.
Link: The handler uses the existing command to parse and determine, and writes the cwd executed this time into the new optional field `BashOutput.backgroundSessionCwd`; the formatter reads it and generates this sentence.
`BashOutputSchema` is strict: the old version fails to parse when reading new fields, and the tool card returns to JSON text display without reporting an error (same as `timedOutAfterMs`);
Cold recovery plays back the persistent model text without reformatting. Tool schema, permissions, event types and tools section bytes remain unchanged; only newly generated background results are affected.

Synchronize the background Bash in the subagent (same day): the parent session uses the subagent started by the foreground Agent, and the completion notification sentence in the background copy is replaced with
The sentence "There will be no more notifications after the final reply. If you want the result, wait for it before the final reply" (original text, see 04-bash.md "Model result mapping rules").
Link: When subagent starts the child, press `request.background` to fix `subagents.startedInForeground` (unchanged after startup, and will not change when switching to the background midway)→
runtime tool executor → `ToolExecutionContext.syncSubagent` → write optional field `BashOutput.backgroundInSyncSubagent` → formatter when Bash switches to the background.
The new field has the same downgrade rules as `backgroundSessionCwd`; the child life cycle (save notification, normal end without terminating the background process) remains unchanged.

## Bash read-only list supplement (2026-11-14)

After the Explore child agent inherits the Plan of the parent session, the read-only Bash will be rejected if it is judged not to be read-only. This time only the read-only list is expanded and the compressed package list is added.
Windows queries, `iconv`/`xxd`/`command -v` and several git history queries. The link remains unchanged: AST parsing → readonly policy →
runtime capability(`readOnly`/`needsApproval`) → permission service. The scope of influence is all users of the same list:
These sections can be omitted for Plan release, Build approval-free, Memory Agent executable, and prefix authorization. The tool schema, description, events and UI remain unchanged;
The `cmd`/`legacy-shell` dialect is determined by the CMD read-only policy, in which git reuses the git determination of this list (`isGitReadOnlyCommand`,
`hasDangerousGitGlobalOption`), so the new form of git also takes effect under CMD. See [04-bash.md](04-bash.md#read-only-bash-allowlist) for the rules.
(The previous sentence refers to the front desk. Memory Agent only uses the CMD policy when executed through cmd.exe. `legacy-shell` on POSIX still uses this list, see the 2026-11-16 entry above.)

## Agent always runs in the background switch (2026-11-18)

- Added switch `AgentRuntimeConfig.subagents.alwaysBackground`, enabled by default; CLI `--agent-always-background on|off`,
  App settings "sub-agent always runs in the background" (`agentAlwaysBackgroundEnabled`, read once when creating or cold restoring the runtime).
- Enable: The input schema of Agent/Task does not have `run_in_background`, and the background line in the description is
  `- Subagents run in the background; you'll be notified when one completes. Never fabricate or predict a pending agent's results — the notification is never something you write yourself; if the user asks before it arrives, say it's still running.`
  Each call returns `async_launched` directly (the text of the launch receipt remains unchanged), and the result is sent back in the subsequent round through `<task-notification>`.
  When the model or plug-in directive is still passed into `run_in_background`, the runtime schema parses and discards this field without reporting an error.
  Disable background execution (`modelOverride.background: "deny"`) and silently change to the foreground without reporting an error.
- Off: schema, description and execution are the same as before the switch appears (`run_in_background` comes last, tools section bytes remain unchanged).
- The reading side no longer only infers the background from the original input, both switch values ​​are applicable: the running inference of bootstrap subagent directory query is used instead
  `launchAcknowledged` (`part.metadata.background`, see the launch receipt prefix for old parts); App’s Agent card also recognizes structured output
  `status: "async_launched"` with launch receipt. The fields in the old session history will not be rewritten, and the reading side will continue to be compatible.
- Workflow child sessions (`taskType: "workflow_child"`, such as nodes of `/expert`) are fixed to run on close: the node only reads the reply for one turn,
  Completion notifications behind background subagent have no readers.
- `pixcode -p`,`--target` and `-p "/goal …"`,`-p "/expert …"` Will not exit before the background work is completed, regardless of the switch value. See the root directory for rules.
  `docs/dynamic-workflow/launch.md` "Headless runs".
- Cache: The bytes of the tools section change when it is turned on. After the upgrade, the cache will be invalidated once for the first request of each main session; the subagent does not have Agent tools, and the tools section will not change.
  The history that has been sent (foreground hand-back) is replayed as it is according to `metadata.modelContent`, without modification.
- For rules, see [07-subagent.md](07-subagent.md) "Current Implementation of PixCode".

## Fields added after stripping off legacy session events (2026-11-06)

The `session/events` of legacy v1 is composed of `bootstrap/src/pixcode-protocol/session-mapper.ts` to spread the payload of CLI events as a whole, the App side is strict schema, and the whole page is `safeParse`. After being added to the CLI event, fields not declared in the legacy schema must be stripped off in the mapper without changing the App's schema (the old desktop that has been installed will also fail the entire page). Two things have been added this time: `readOnly` and `sideEffectScope` of `ToolCallStarted` (parsed side effect capabilities, only for core and dynamic-workflow), `fullAccessSupported` of `PermissionRequested` (only for v4 approval). Consequences when omitted: App's `readSession(view: "summary")` reads `executionId` through the event, the tool is called, and the running session reports ZodError and cannot be interrupted (runtime evidence of PLM-JARVIS-2 on 2026-11-06; the sample plug-in Jarvis has been moved out to the market warehouse, and the E2E has been deleted). Regression is guarded by `bootstrap/tests/session-mapper-legacy-strip.test.ts`. In the future, add fields to tool or permission events, and decide whether to strip the legacy mapper.

### Session-level state capsule life cycle

Goal and Todo are retained by session; accepting new real user input does not clear the two completion status summaries. Goal is replaced by the new goal and Todo is replaced by TodoWrite. Activity records are retained by session, and the presentation phase follows the turn boundaries below. The same reduction path covers live and hydration without changing tool schema, executors or persistence events. Subagent's most recent 100 entries and the upper limit of summary length will continue to be retained, and the complete results will be accessed from the history directory.

Goal's old summaryHidden is a compatible field and its sending hidden event is no longer generated. Activity's activitySummaryDismissed only closes the details but does not delete the records.

### Activity round display boundary (2026-11-13)

Goal and Todo are still per session. Activity uses activitySummaryDismissed as the display boundary of ended details: when the real user input is accepted, the ended work, child, and run identities are recorded, the actual records are not deleted, and the still running items are not hidden. live and hydration share reduction. Restore the valid running events of the same work/run and cancel the corresponding old mark; the new execution of the child and the new end time of cold recovery unhide the old results. UI The results of this round and the historical directory are displayed in stages; when there is only a directory, a neutral activity icon is used, and the old result status is not displayed.

When cold recovery fills in the history child, the seed needs to synchronously fill in the archive identity of the existing input boundary: records whose end time is no later than the boundary and are not running are included in the history, and newer results continue to be visible; the complete end record and the existing archive identity are retained. Continuous input and resumption still use the same rules and do not create a second set of time boundaries in the UI.

## Activity total number of successes (2026-11-18)

The fallback identity is based on the active branch truncation that Core has committed: `RewindTriggered.removedMessageIds` is an optional list of actual removed messages; failure, workspace-only fallback does not provide this fact. The cold recovery seed saves all source message IDs along the existing child candidate resolution and reuses the resulting transaction index. Earlier unprojected row children are not lost due to rollback in subsequent rounds; success contributions are retained if the same child still has any retention source. Delete the truly undone child and publish the count in the same transaction. Missing fields in old events are only deleted using explicit rows, without guessing that the seed identity has expired. The new fields only belong to CLI internal events and cold seeds, and do not change tool input, permissions or App wire schema.

Long history recovery constraints: Full Workflow count reads use parent session index, baseline remains consistent with incremental upgrades, run/actors from other sessions are not scanned. When the same child is re-run, the outcome index point is updated to a non-final state, removing its successful contribution but retaining its identity; the backup cannot be deleted in order to restore the entire table of a child's triggered transaction Map. True rollback/identity removal still clears the corresponding keys. Ten thousand-level historical regression covers acceptance, rejection, error throwing, reconnection and counting of successful → recovery → re-settlement, retaining the existing rollback semantics; without changing the tool or agreement contract.

Incremental publishing is independent of preview delta: the same transaction compares the derived complete success number with the published value of the snapshot, and the state changes of the child outside the preview must also be published; atomic rejection/exception rollback is retained. Background execution changes only trigger child materialization when the set of blocked child agent identities changes, the normal Bash lifecycle does not scan the full history. Tool schema, execution, permissions, and storage remain unchanged; both delivery profiles verify delta and reconnection numbers, irrelevant Bash costs, and true child blocking status.

Long history cost constraints: full child/run outcome and Workflow actor attributed indexes use existing atomic transactions,
Cannot be fully copied in every candidate event. The total number of successes is a derived scalar of these indices, determined by the same ProductProjection
Increases or decreases when identity status or actor ownership changes; normal node progress does not traverse the complete history. Full child seed when replacing
Allows reconstruction of derived values. When a candidate is rejected or thrown incorrectly, the index, water level and count are rolled back together; the unknown total is still output as null.
Values ​​are restored only after the complete seed is reached. No additions to UI caching, timing synchronization, or new authoritative count sources are allowed.

Tool schema, permissions and execution remain unchanged. V4 ProductProjection is derived according to the latest state of the complete child/run
`completedActivityCount`, add snapshot/state patch as an optional non-negative integer or null; this number does not contain Bash,
Workflow actors are not duplicated in standalone Subagents. Preview cropping does not affect total; cold recovery from full child seed
And journal event reconstruction, index and projection atomic commit, duplicate/old run sequences are not accumulated.
The consumer side does not cache the count; desktop continuous and mobile replayable use the same field. See details
Root `docs/ui/chat-summary-panel.md`.

Activity cold recovery supplement: Synthetic settlement explicitly identifies the source and does not preempt the real journal sequence; real event deduplication is only advanced by real events. Summary query failure is isolated by V4 bridge and recorded as warn, the complete number is set to null, and the available history and live buffer are retained; the partial projection is not disguised as a complete count before the complete seed is restored. Tool execution, permissions and database structure remain unchanged.

Cold recovery first frame and mixed results supplement (2026-11-18): The history-first first frame that has a persistent history but no runtime record must be explicitly marked as unknown; the complete count is still 0 for a new empty session. Unknown and historical text will be retained on initialization failure and reconnection, and accurate values ​​will be restored from the complete seed after ready. Whether the total is known or not does not determine the observed success status: "Completed" is displayed when there are no runs/failures and a successful result, no number is displayed when unknown; the stop summary is retained only when all stops are made and there are no known successes. Failures still display the number of failures according to the existing priority. The regression covers first frame/failure/retry ready for both delivery profiles, and unknown + successful stop mixing/stop only/failure.

Activity real-time materialization supplement: Live, strict playback and batch playback all use the actual input of delta to determine whether to reconstruct the sub-agent projection. Text, inference, and non-subagent tool lines do not trigger full child outcome reconciliation; subagent line changes, deletions, related permissions, or background execution state changes still trigger; legal child start/stop requires updating of identity verification and stop controls even if there is no visible delta. The unchanged child status and end time are not written to the transaction index repeatedly. Use the continuous/replayable path of the real publisher to verify the full table iteration and outcome writing of ordinary streams without a history of 10,000 levels.

Approval materialization cost constraints (2026-11-19): pendingInteractions changes only trigger child materialization when the child is waiting for the identity collection to change, using the same dependency caliber as Bash blocked collections. The main agent's approval application/release does not access the complete child outcome index; multiple approvals for the same child only update their summary when the child enters waiting for the first time and is released for the last time. Both delivery profiles return.
