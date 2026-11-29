# Bash Tool

## Current execution contract (2026-09-07)

This direct write reconstruction is executed according to the root directory `docs/bash-background-parity.md`: POSIX append/no-follow, Windows w,
stdout/stderr share an open fd; 5 GiB / 5 seconds soft threshold; root exit settlement, no waiting for pipe EOF.
The large output in the front end retains the complete file. By default, it reads the header 30,000 bytes (maximum 150,000) and returns the complete file path. There is no more
64 MiB artifact truncated. Small output and over-limit files in the foreground are cleaned using best-effort, and files are retained in the background.
Progress tail read 4 KiB, extract 5/100 row preview, byte count and estimated total row count, enter event through `outputPreview`,
V4 tool line. Desktop only displays the preview text and does not display the number of lines/bytes; the TUI does not change, and TaskOutput still reads the beginning in the running state and the tail in the final state.
2026-09-08: Bash adds strict `bash_output` display to the normal final state of partial output/preserved files, carrying bounded header text, true truncation flag and optional canonical file path; Desktop displays partial output prompts and file entries, and does not parse the model envelope.

## position

`Bash` executes a shell command and returns the output. Although it is called Bash, it assumes the role of a general-purpose shell execution tool.
provider-visible output takes the "Model result mapping rules" of this article as the baseline.

## Enter contract

`Bash` inputs are strictly objects:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `command` | `string` | Yes | The command to execute |
| `timeout` | `number` | No | Foreground waiting budget, milliseconds, limited by the maximum value; the budget will expire immediately after the task is submitted to the background |
| `description` | `string` | No | Human-readable active voice description, used for UI and permission descriptions |
| `run_in_background` | `boolean` | No | Whether to convert to background task. The startup result returns the task ID and output file path; upon completion, a short notification is injected into the model |
| `dangerouslyDisableSandbox` | `boolean` | No | Request to bypass sandbox, controlled by policy |

`timeout`, `run_in_background` and `dangerouslyDisableSandbox` in provider-facing JSON Schema
are still `number` / `boolean` respectively, but runtime validation is compatible with common semantic output, such as
`"30000"`, `"true"`, `"false"`, `"1"`, `"0"`.

`argv`, `cwd` and `env` are not model-visible inputs to the Bash tool. The model is only responsible for spelling shell command; working directory
From the session cwd, the environment variables use the default inheritance strategy of the executing adapter and set the session context variables fixedly on it:
`CLAUDE_CODE_SESSION_ID`, `CLAUDE_SESSION_ID`, `PIXCODE_SESSION_ID` are the current session IDs,
`CLAUDE_PROJECT_DIR`, `PIXCODE_PROJECT_DIR` are the session workspace root directory (the working directory when the session is created, not accompanied by `cd`
change). This set of variables is consistent with the plug-in environment of hooks. After the custom command `!` block is transferred to Bash, and the plug-in script is
It relies on them when reading in its own process. `ExecutionPort` can continue to be retained
`argv/cwd/env` is intended for use by hooks, internal runners, or subsequent non-model calls, but must not be exposed to models via the Bash tool schema.

`_simulatedSedEdit` A class of internal fields that do not enter the model schema. If PixCode supports internal extension fields, it must be separated from the model visible schema to prevent bypassing permissions or sandboxes.

## Output contract

Output:

| Field | Type | Description |
| --- | --- | --- |
| `stdout` | `string` | The output of Bash command's stdout/stderr merged in the order of Node `data` callback |
| `stderr` | `string` | execution framework errors, timeout/cancel messages, or shell reset prompts |
| `rawOutputPath` | `string?` | Large MCP output raw path |
| `interrupted` | `boolean` | Whether it was interrupted |
| `isImage` | `boolean?` | Whether stdout is image data |
| `backgroundTaskId` | `string?` | Background task ID |
| `backgroundedByUser` | `boolean?` | Whether the user manually backgrounds |
| `assistantAutoBackgrounded` | `boolean?` | Whether to be automatically backgrounded by assistant mode |
| `backgroundSessionCwd` | `string?` | When the command to transfer to the background will change the directory, record the session cwd when transferring to the background (the cwd executed this time); the model copy explains accordingly that the session cwd remains unchanged |
| `backgroundInSyncSubagent` | `boolean?` | The background command belongs to a synchronously started sub-agent (the parent session starts it with the foreground Agent); the model copy states accordingly that there will be no further notifications after the final reply |
| `dangerouslyDisableSandbox` | `boolean?` | Whether to request to bypass the sandbox |
| `returnCodeInterpretation` | `string?` | Special return code explanation |
| `noOutputExpected` | `boolean?` | Whether no output is expected on success |
| `structuredContent` | `any[]?` | Structured content block |
| `persistedOutputPath` | `string?` | Large output path |
| `persistedOutputSize` | `number?` | Large output original size |
| `ghRateLimitHint` | `string?` | The original stdout of the non-failed foreground `gh` result is appended to the model's system-reminder when it hits the rate limit |

The visible results of the model need to be processed:

- `Bash` must implement a dedicated `formatModelContent`, and the model visible tool result defaults to ordinary text after stdout/stderr concatenation, rather than the `BashOutput` JSON string.
- Bash opens canonical output asynchronously before spawn, and stdout/stderr share the same fd; the parent process closes the fd after spawn.
  Without going through the Node collector, the user command is not spliced ​​and redirected. Host POSIX uses append/no-follow/0600,
  Windows uses "w" (Git Bash is the same as CMD); switching between front and back does not reopen files.
- The failure of open is settled by spawn_error; the failure of sub-process writing is reflected by its exit result. Final state empty stdout, non-zero exit and
  When it is not 137, execute statfs on the output directory and retain the existing space/inode output loss diagnosis.
  persistOutput="always" preserves zero-byte file identities; other small outputs are read back and an effort is made to remove redundant files.
- Windows append-only handles triggered MSYS compatibility issues; use Windows "w" opening method instead
  After passing the verification, ordinary Bash uniformly uses direct file output. Generic argv/Hook continues to use pipe/collector.
- The successful path needs to strip the `<claude-code-hint ... />` lines before the model's visible stdout; hint stripping precedes subsequent processing such as image / stale read / gh rate-limit.
- Image output is converted to image content block; if it cannot be recognized as a supported image block, it falls back to text. There are three identification conditions: the type declared by the data URI must be consistent with the magic bytes detection result (only PNG, JPEG, GIF, and WebP are recognized); the actual number of bytes of WebP cannot be less than the total file length declared in the RIFF header (length field + 8); when the resize adapter is configured (the production link will always be injected), resize must succeed. Any failure of resize (decoding failure, or budget/request failure such as `too_large`, `invalid_request`, `unsupported`, `empty`, etc.) falls back the text. It cannot be released based on magic bytes only: the header of a truncated or damaged image is intact, and it will be rejected by the provider when sent as an image block. The bad image will be replayed along with the session history, and all subsequent requests will fail. The price is that a small number of legal images that the resize adapter cannot decode also fall back text. There are two reasons for needing type consistency check: the resize adapter transparently transmits WebP as it is without decoding; it decodes other formats according to content, but returns the original bytes according to the declared type. WebP does not decode, so truncation is checked separately. These conditions can detect truncation (except when the GIF is only missing the end byte), but cannot detect all content corruption: WebP does not decode; JPEG and GIF decoders will be fault-tolerant, and images with partially damaged content will still be sent as images. Read-only inline preview when stdout artifact exceeds 20MB, preview has been truncated: PNG, JPEG, GIF decoding failed, WebP length is insufficient, all fallback text.
- When interrupted or canceled by the user, append `<error>Command was aborted before completion</error>` after the stderr section so that the model can stably identify the unfinished state.
- Hard timeouts (foreground command whose first token is `sleep` reaches budget, structured `status: "timed_out"`) are projected as failure results, `is_error: true`, without the above `<error>` tag. The body contains sequentially `Exit code <exitCode>` (fixed to 143 across all three OSes via direct file write path), `Command timed out after <duration>`, and collected output:

  ```text
  Exit code 143
  Command timed out after 1s
  ```

  The output is the same as the failure result. Keep the blank lines at the beginning: do not strip hint lines, do not convert to images, do not add gh rate limit prompts, do not use `<persisted-output>`, and if it is too long, keep the beginning and end according to the "Failure Result" entry below.

  The duration is formatted by the Bash projection according to the actual timeout milliseconds in effect for this call, without the universal copy of the adapter: if it is less than 1 minute, round up seconds and round down (0 is `0s`, less than 1ms is `0.0s`, 50ms is `0s`, 1500ms is `1s`); when it is 1 minute or more, it is rounded to seconds and written as `Xm Ys`, `Xh Ym Zs` or `Xd Yh Zm` (120000ms is `2m 0s`, 600000ms is `10m 0s`, 3600000ms is `1h 0m 0s`). The copywriting of the timeout transfer to the background remains unchanged (see `timedOutAfterMs` below).
- The provider-neutral mapper itself only writes `is_error` based on `interrupted`; the PixCode production link is not non-zero and throws an exception when exiting, so it is necessary to mark the ordinary failure results as error in the provider-visible projection layer, and output `Exit code N` + stdout/stderr text. `grep` has no match, `diff` has differences, and `test` has a false condition. Such semantic non-zero exits are still not provider errors.
- The failure result is not passed `<persisted-output>`: The text is `Exit code N`, inline stdout (the first 30000 bytes, keep the blank line at the beginning, only remove the trailing blank), stderr is trimmed after being spliced ​​by lines, without background, stale read, gh rate limit prompts. When the total length exceeds `10000 + 1024` characters, the first 5000 and last 5000 characters are retained, and the middle characters are replaced with `\n\n... [K characters truncated] ...\n\n` (K is the number of characters to be deleted). This text has been limited to character length, and Bash declares it with `isModelContentBounded`; the general serializer no longer writes or truncates according to the 30000 bytes of `resultBudget`. stdout only collects the first 30,000 bytes, so the model sees the beginning and end of these 30,000 bytes; the excess part (including the real end) cannot be seen, and the file path is not given. The head and tail text of multi-byte text (e.g. Chinese), which can exceed 30000 bytes, is also inlined as is. The successful result will still be placed according to the budget of 30,000 bytes.
- `staleReadFileStateHint` is a model-oriented stable hint that needs to be appended as a text segment and cannot be lost because the result is no longer JSONized.
- The large output of successful results is written to tool-results/execution artifact (failed results are not saved to disk, see the previous item). Only `<persisted-output>` style preview, full path and original size are given, and the full JSON or large stdout is not fed back into the model context. Whether persisting an output artifact from an execution adapter or a `resultBudget` artifact from a generic serializer, Bash must follow the same set of Bash-specific provider-visible projections.
- Background tasks return the task ID and output path, and the model visible copy should indicate that the task is still running in the background and where the output is written.
- The background task start return must contain the immediate `Read` of canonical output path;even if the command has not yet written any
  Bytes, the adapter must also create the file before spawning. New Bash executions no longer generate a second stderr log file;
  The historical split-path field is only used for compatible reads and cannot be exposed to providers at the same time.
- Save the original text of the command when a background task is registered in the task registry. compaction is used when compensating running background commands. For text, see "Background Task Status" of [rewind-compact](../rewind-compact.md).
- After the background task is completed, failed, stopped by timeout, cancel or output-limit, the runtime needs to inject a short `<task-notification>` into the message history of the next model request. The notification only contains `task-id`, optional `tool-use-id`, status, summary and output file path, not the full stdout/stderr; the model continues to call `Read` when it needs to read the log.
- Structured `status`, `exitCode`, `stdoutBytes`, artifact path and other fields are retained in structured output, events, UI, PixCode app-server and debug; they should not become the main form of visible results of the model.
- App tool cards (V4 projection matches legacy snapshot path): failed notifications for background commands overwrite the launch ACK and render as standard tool errors. Execute cards display notification summary `Background command "<description or command>" failed with exit code <N>` (omits `with exit code <N>` if no exit code), and no longer display command output or launch ACK; output remains in output files.

### Model result mapping rules

The following rules are the mapping basis for model visible results. PixCode tests need to cover the following cases:

- `structuredContent` is returned directly as tool result content when it is not empty, and has a higher priority than `isImage`, stdout, stderr, background copy and prompt fields.
- `isImage=true` only returns the image content block if stdout is identifiable `data:image/*;base64,...` and the image type is supported; otherwise it falls back to the normal text path. The handler only sets `isImage=true` when the declared type is consistent with magic bytes, the actual number of bytes in WebP is not less than the total file length declared in the RIFF header (length field + 8), and resize is successful (when the resize adapter is configured); `isImage=false` is set when resize fails (including decoding failure), the type is inconsistent, or WebP is truncated, and stdout retains the original data URI text.
- Ordinary text stdout first executes `replace(/^(\s*\n)+/, "")` to remove leading blank lines, and then executes `trimEnd()` to remove trailing blanks; stderr uses `trim()`.
- `persistedOutputPath` only generates `<persisted-output>` copy in non-backend text results. Preview the first 2000 characters of the normalized stdout, and try to truncate it at the last newline after the first half; use 1024-byte, no-space `bytes` / `KB` / `MB` / `GB` for the large and small copy, such as `2KB`. When the serializer writes additional artifacts due to `resultBudget`, it must also call the Bash-specific persisted projection instead of the general tool output copy; however, if the over-budget content comes from `structuredContent`, complete structured blocks cannot be retransmitted in the projection, and the artifact preview should be retained.
- When `interrupted=true` is appended to the stderr section, `<error>Command was aborted before completion</error>` is marked as error by the mapper; hard timeout exceptions are used to project the failure result without adding this mark. Ordinary failed commands and hard timeouts are also provider-visible error results; PixCode generates this result at the projection layer instead of relying on the mapper's `exitCode` judgment.
- `backgroundTaskId` generates three types of copy: normal background, user manual background, and assistant-mode automatic background. Ordinary background copy must include "still running/will be notified when completed/use Read to view the output file"; assistant-mode automatic background copy must include a 15s blocking budget and it is recommended to use subagent or `run_in_background` for long tasks.
- When the foreground command reaches the timeout budget and then moves to the background (the structured field `timedOutAfterMs`, which is the actual timeout milliseconds that takes effect, can be a decimal), the first sentence of the ordinary background copy is changed to `Command did not complete within its <N>s timeout and was moved to the background (ID: <id>).`, N is the number of seconds rounded (at least 1); the subsequent output path, completion notification and Read prompt remain unchanged. When the old version reads `timedOutAfterMs`, strict's `BashOutputSchema` parsing fails, and the tool card returns JSON text display without reporting an error (session-persistence.md "Old version reads new data").
- In non-failed results, both `staleReadFileStateHint` and `ghRateLimitHint` are appended to the end as independent text segments and cannot be lost because the Bash result is no longer JSONized; `ghRateLimitHint` is only calculated based on the original stdout in the foreground result. The provider-visible error text of the failed result does not append these two paragraphs.
- For the command in the synchronization subagent to go to the background (`backgroundInSyncSubagent: true`), the `You will be notified when it completes.` in the background copy is replaced with: `If it exits while you are still working you will be notified, but it is terminated when you give your final response and no notification can follow that — so do not end your turn to wait for it; if you need its result, wait for it before giving your final response.`. Both explicit background and timeout to background are applicable, and the rest of the sentences remain unchanged. "Synchronization" is determined when the subagent is started: if the parent session uses the foreground Agent to start the subagent, all its background commands will use this sentence, and it will be the same after it is transferred to the background midway (send immediately, foreground timeout); if the subagent is started in the background and resumed with SendMessage, ordinary copy will be used. This sentence is true for PixCode: the subagent seals its own background notification when it ends, and there will be no more notifications after the final reply (`07-subagent.md`); PixCode does not terminate these processes when the subagent ends normally, and the process continues to run until the end or the maximum running time of the subagent background Bash. This sentence is not added to the main conversation.
- When the command to the background will change the directory (`backgroundSessionCwd` has a value), add a line break at the end of the background copy: `Session cwd remains <cwd>; directory changes made by the backgrounded command do not apply to subsequent commands.`. Applicable to both explicit background and timeout to background. Judgment: Any simple command name after command parsing (after removing the `command`, `builtin`, `noglob` prefixes) is `cd`, `pushd`, `popd` or `chdir`; subshells `( … )`, `{ …; }` and control structures are not expanded internally. If the command exceeds the upper limit of the parsing length or the parsing error is thrown, it will not be added; if only part of the statement parsing error occurs, it will be judged according to the parsed command. This sentence holds true for PixCode: the session cwd is not written back when the background command ends (the main thread only writes back successful commands in the foreground). When the old version reads `backgroundSessionCwd`, it is the same as `timedOutAfterMs`, strict schema parsing fails, and the tool card returns to JSON text display.
- Even if the background result has `persistedOutputPath`, the visible content of the model only uses the background description copy and does not generate `<persisted-output>`.
- `bash_progress` / tool JSX update, user manual background entry and `_simulatedSedEdit` belong to the runtime / UI / internal surface; the provider-visible conformance suite only covers the final tool result content, and the end-to-end event capability should be placed in an independent runtime suite.

## Behavioral semantics

Core process:

1. Verify the input schema; then `validateInput` intercepts the front desk sleep (see "Front desk sleep interception" below), before hooks and permissions.
2. Dynamically determine whether it is read-only. Only commands that pass readonly command validation are concurrency safe.
3. Parse commands are used for permission matching. Complex, unparseable, or suspicious commands default to ask.
4. Decide whether to sandbox based on sandbox configuration, exclusion rules and `dangerouslyDisableSandbox`.
5. Normalize the session cwd to an absolute path and use it as the command working directory; Bash tool input does not accept custom `cwd`.
   After the command ends, when the captured cwd is in the workspace, write it back to the session cwd according to the writing method of the workspace root plus the relative path; when leaving the workspace, write it back to the original workspace root. Different ways of writing the same directory (symlink, `/private` alias, drive letter case) are written back in the same way as root, and the environment announcement will not treat them as directory changes.
6. Call the unified shell adapter and execute `command` in shell mode.
7. The default front-end wait budget is configured, allowing input to overwrite but not exceed the maximum value; the budget must be cleared after background submission.
8. Start the progress flow after exceeding the progress threshold.
9. Support `run_in_background` and record background tasks.
10. Support users or assistants to automatically transfer long tasks to the background.
11. Interpret special return codes after command completion, tracking git operations and code indexing usage.
12. Handle stdout/stderr, sandbox violation comments, image output, and large output disk placement.
13. Return structured output.

### Front desk sleep interception

Waiting for a fixed length of time in the front desk will occupy the entire turn, and the model cannot see changes during the period. When waiting for conditions, you should use the background until loop, and when waiting for started commands, you should use
`run_in_background`, both will notify the model when it ends. So Bash's `validateInput` rejects foreground commands starting with a long sleep:

- Only look at the first top-level element. The command is parsed according to unbash, and the top-level `;`, newline, `&`, `&&`, `||`, `|`, `|&` are expanded. The first element is the subcommand to be seen.
  Simple command removes redirection (`sleep 30 > /dev/null`, judge by `sleep 30`), retains the forward assignment (`FOO=1 sleep 30`, releases);
  Subshells, `{ …; }`, control structures and pipelines with `!` or `time` (`! sleep 30`, `time sleep 30`) are judged according to the original text,
  So there will be no match. When the command exceeds 10,000 characters or there is an error in parsing, the entire command will be judged.
- The first element matches `^sleep\s+(\d+(?:\.\d*)?)\s*$` after removing the leading and trailing blanks, and the number is evaluated according to `parseFloat`, and is rejected when `>= 25`.
  `sleep 25s`, `sleep .5`, `/bin/sleep 30`, `timeout 40 sleep 30`, `echo a; sleep 30` are all allowed.
- There are only two reasons for rejection: when there is only one element, it is `standalone sleep N`;When there are elements behind it, it is `sleep N followed by: <remaining elements>`,
  The remaining elements have their leading and trailing whitespace removed and are connected with a space (the operator is not retained). N Press `parseFloat` to output, `sleep 25.0` is displayed as `25`.
- Skip: `run_in_background: true`; the execution port does not support the Bash background lifecycle (there is no alternative to point to when the background is unavailable);
  The shell is `cmd` or `legacy-shell` (the command is not Bash syntax, Bash AST cannot judge, and the until loop in the reject literal cannot be used;
  Uninitialized shell selection is handled as posix, same as guarded matching). The main session, subagent, and headless all intercept.
- The result is handler failure, errorCode 10, and the executor is packaged as `<tool_use_error>…</tool_use_error>` with `is_error`:

```text
Blocked: standalone sleep 25. To wait for a condition, run an until-loop with run_in_background: true (e.g. `until <check>; do sleep 2; done`); you are notified when it exits. To wait for a command you started, use run_in_background: true. Do not chain shorter sleeps to work around this block.
```

- Rejected commands do not run PreToolUse hooks, do not request permissions, and do not start processes (executor's `validateInput` demarcation, see
  00-tool-change-chain.md "Tool error packaging and text"). After PreToolUse hook rewrites the input, the executor only checks the schema again.
  `validateInput` is no longer run, so the long sleep rewritten by hook is not intercepted.
- Does not affect: Foreground sleep shorter than 25 seconds, timeout to background (the first command with original token `sleep` still does not enter timeout to background, see root directory
  `docs/bash-background-parity.md`), hard timeout, background commands.

## Prompt constraints

Bash prompt has several types of strong constraints on the model:

- The main agent does not obtain `Glob/Grep` directly; the warehouse file name or content search is first delegated to `Agent(subagent_type=Explore)`.
- `Glob/Grep` is only available within the Explore child runtime; do not ask the model to call a non-existent search tool in the main Bash prompt.
- Use `Read` first to read files, do not read files or images through `cat/head/tail/base64/file`.
- Use `Edit` first to edit files, do not use `sed/awk/perl -pi` to modify files.
- Use `Write` first to write files. Do not use shell heredoc, `echo >` or redirection to create files.
- Reply text directly to user instructions, do not use `echo/printf` instead of natural language responses.
- Bash is mainly used for running tests, builds, package managers, git/gh, system commands, scripts and shell operations not covered by dedicated tools.
- Multiple independent commands can issue multiple Bash tool calls in parallel.
- Only use `&&` for commands with dependencies.
- Avoid unnecessary sleep: use the background until loop when waiting for conditions, and use `run_in_background` when waiting for a started command; a foreground sleep of more than 25 seconds is performed by
  `validateInput` rejects ("foreground sleep interception").
- git destructive operations must have explicit instructions from the user.
- Don't skip hooks or signing unless explicitly requested by the user.
- Use `$TMPDIR` for temporary files in sandbox mode, do not write `/tmp` directly.

PixCode prompts can be shorter, but these constraints should become tool policies and tests, rather than just relying on prompts.

provider-visible descriptions include "Command output is displayed to you, not reliably to the user.",
`timeout` line and "max 600000 for a foreground command" in the parameter description (background submission will clear the foreground deadline, the upper limit only constrains the foreground),
And the "Say what the command does in plain words..." paragraph in the `description` parameter. Git segments are not required to be in
Append a signature line at the end of commit/PR: PixCode does not issue a signature line.

There are three other fixed words in the description (2026-11-15):

- cd specifies the continuation rule in one line (for the behavior, see step 5 of "Behavioral Semantics" above, there is no change):
  "- \`cd\` carries to the next call only in the main session, if the command succeeds and ends inside the working
  directories. Outside them the shell returns to the start folder; otherwise it stays where it was. Prefer absolute
  paths — \`cd\` in a compound command can trigger a permission prompt. Shell state (env vars, functions) does not
  persist; the shell is initialized from the user's profile."
- `run_in_background` Add a sentence at the end of the line: "Foreground \`sleep\` of 25 seconds or more is blocked; to wait on a condition,
  run an until-loop with \`run_in_background\`." ("foreground sleep interception").
- Add a line after the `gh` line in the Git section and before "Commit or push only…": "- GitHub notifies the owner of any \`@name\` written
  in a PR, issue, or comment. Write a bare \`@name\` only for a real login you mean to notify. Put roles,
  placeholders, and code (\`@human\`, \`@reviewer\`, \`@types/node\`) in backticks or drop the \`@\`, even when copied
  from project files."

The three points are the same in the main session and the sub-agent, and do not change according to the model or whether `gh` is available (the above is folded by row, but in fact they are all single rows).

## Permission model

`Bash` is a dynamic permission tool:

- `isReadOnly(input)` is judged by command parsing and readonly validation.
- `isConcurrencySafe(input)` is equal to read-only judgment.
- command permission supports exact, prefix, and wildcard.
- The compound command must be split into subcommands, and any subcommand matching the hook or deny rule will be triggered.
- fail closed to ask when it cannot be parsed safely, is too complex, or contains dangerous semantics.
- deny rules cannot be downgraded to ask by complex commands.
- The sandbox is an independent boundary and is not equivalent to WebFetch's pre-authorized domain name.
- `dangerouslyDisableSandbox` can only take effect if allowed by policy and approved by the user.

PixCode should split shell permission into three levels:

- `ShellParserPort`: cross-platform parsing of shell commands and argv views required to extract audit/permissions.
- `ShellPermissionPolicy`: rule matching, dangerous semantics, readonly judgment.
- `ExecutionPort`: actually executes commands and processes timeout, cancel, stream, and sandbox.

### Direct adb execution admission

Direct adb is permitted without Android MCP. The security boundary is the
workspace executable path, not the adb name or plugin availability.

Before starting any foreground/background process, Bash finds statically known
adb command words with the parser of the selected dialect: POSIX/Git Bash or
CMD. `legacy-shell` is only the POSIX `/bin/sh` fallback (Windows no longer
produces it), so it uses the POSIX parser only. Quoted arguments, heredoc bodies
and other argument text are never treated as adb command words and are not
rewritten.

The execution adapter resolves each word asynchronously. Explicit paths are resolved against
the invocation cwd; bare names search configured/default Android SDK locations
before absolute PATH entries. Empty, relative, and workspace PATH entries are
skipped; no `where`, `which`, or workspace executable is run during discovery.
Both the lexical candidate and its canonical real path must be outside the
workspace root (including its real path). A workspace symlink to an external SDK
is still workspace-controlled and is rejected; an external symlink into the
workspace is rejected too.

Bash substitutes only the executable word with the checked, quoted canonical
absolute path. This pins the check and execution to the same target, including
bare adb on CMD, where a second search would otherwise select cwd first. All
identified invocations are checked before any segment of a compound command runs.
SDK/PATH lookup uses the execution adapter environment; it does not run shell
startup files to discover dependencies. A shell-only PATH change can be handled
by using the installed SDK's absolute path. Relative paths are pinned to the
invocation cwd, not guessed from preceding shell `cd` or wrapper state changes.

```text
Bash input → existing permission flow → identify direct adb words
  → execution adapter resolves paths and checks workspace ownership
    ├─ workspace path → PermissionDenied (workspace-adb-blocked), no process
    ├─ external executable → substitute its canonical absolute path → execute
    └─ missing executable → actionable SDK/PATH error, no workspace fallback
```

Approval cannot bypass workspace rejection. Foreground and background share the
same preparation. CMD `@` prefixes and `call`, POSIX `command`/`exec`, and already
supported transparent wrappers retain their parsing behavior. Source spans keep
CMD syntax prefixes separate from quoted literal `@` file names. Arguments,
redirections, command order, normal build commands and project scripts are not
rewritten. Lookup-only `command -v/-V adb` and ordinary mentions of adb remain
unchanged. Paths that cannot be safely represented in CMD return an explicit
configuration error instead of allowing command expansion to change the target.

This remains a bounded check for literal direct invocations. Script bodies,
interpreter programs, dynamic expansion and unsupported shell syntax are not
inspected; permitted project scripts retain their existing capabilities. It is
not a subprocess sandbox. Android MCP keeps its independent SDK/PATH hardening
and is optional. iOS is unchanged.

Regression covers workspace relative/absolute adb, CMD prefixes, compound
commands, external SDK paths and bare names, symlinks in both directions,
workspace/relative PATH entries, missing SDK, all approval modes, and both
execution paths. Real-process fixtures first prove the fake binary's marker
works, then prove denied calls never create it, allowed SDK calls succeed, and
normal Node scripts and a TypeScript build still run. Windows fixtures use native
executables and cover CMD plus Git Bash when installed. Portable CMD parsing
checks do not count as native Windows acceptance.

Run `pnpm --filter @pixcode/core exec vitest run tests/bash-adb-admission.test.ts`
after building the CLI dependencies. The build fixture is a project build script,
not a complete Android Gradle build. This change narrows the original all-adb product rule without reverting the
MCP resolver fix or allowing project-controlled adb binaries.

### read-only Bash allowlist

When running with `cmd` or `legacy-shell` selected, **cannot use Bash AST to determine read-only**: for example
`type # & python script.py` has only `type` left in the Bash AST, but CMD still executes the following Python.
Both shells do not use Bash AST inference read-only or prefix/wildcard allow; it is recommended that authorization save only complete commands.
Complete command and tool-level explicit authorization, yolo/guarded, existing deny/ask matching are reserved; guarded dangerous command determination precedes read-only determination.
The CMD subcommand deny matching still has the original syntax boundaries; POSIX/Git Bash and old internal calls that do not pass selection remain unchanged.

Read-only changed to `bash-cmd-readonly-policy.ts` according to **CMD syntax** Conservative judgment (2026-11-13), it is better to leave it out than to misplace it:

- **Only applies if the actual executor is cmd.exe**: `dialect=cmd` and `path` matches Node's on Windows
  `/^(?:.*\\)?cmd(?:\.exe)?$/i` (only this kind of shell Node can be started with `/d /s /c`), or `dialect=legacy-shell`
  (Adapters fall back to `ComSpec ?? cmd.exe`, which also requires matching this regular pattern). The `legacy-shell` on POSIX is `/bin/sh`, which is still not read-only.
  Starting from 2026-11-17, Windows will directly output `dialect=cmd`, `path=ComSpec ?? cmd.exe`, and the judgment result remains unchanged; Windows `legacy-shell`
  The branch is only compatible and will be cleaned up separately.
  The file name only determines the startup parameters of Node. It cannot prove that the file is CMD, so the shell must also be a full path with a drive letter. After realpath (parse link, short name)
  Equal to `%SystemRoot%\System32\cmd.exe` or `SysWOW64\cmd.exe` (windir is used when SystemRoot is missing). Naked name `cmd.exe`
  (Fallback when ComSpec is missing) Never recognize it: libuv will first look for the file with the same name in the child process cwd, that is, the workspace.
- **Only accepts a single simple command**: the entire string can only consist of whitelisted characters - ASCII alphanumeric, space, tab and `. _ - / \ : * ? + ~ # [ ]`;
  The built-in command additionally allows Unicode letters and combining symbols (Chinese file names), and the external program only allows ASCII (anti-ANSI code page best-fit turns full-width symbols into `"`).
  `& | < > ^ % ! ( ) " ' @ , ; = $` and backticks, line feeds, carriage returns, etc. are not in the white list, so command connection, pipe, redirection, escape,
  Variable expansion, grouping, and quotation marks will be blocked, and word segmentation by spaces/tabs is the actual argv.
- **Command whitelist** (not case-sensitive, no path or concatenations such as `dir/b` are allowed):
  - CMD built-in: `dir` (switches are read-only), `type`;
  - External programs: `findstr`, `where`, `git`, can bring `.exe`. `git` reuses Bash’s read-only subcommands and global parameter rules
    (`-C`, `-c`, `--git-dir`, etc. are rejected) and `isGitRuntimeContextUnsafe`, there cannot be `* ? [ ]` in the parameters.
- **Prevent programs with the same name in Agent-writable directories**: CMD searches the current directory first and then searches in PATH order. Each directory tries the original name and each extension of PATHEXT.
  Writing workspace files in Edit mode is exempt from approval, so external programs require: a known working directory; PATH entries are full paths with drive letters (`C:\…`)——
  Relative, root-relative (`\bin`, cmd.exe resolves according to the drive letter of the execution directory), drive-relative (`C:bin`) entries, and entries beginning with `\\` or `//`
  (UNC, `\\?\`, `\\.\`, `\\localhost\C$` and other writing methods that may refer back to the workspace and cannot access the network for proof) will be rejected.
  Drive letter entries that fall to UNC via realpath (mapped disks, junctions pointing to shares) are also rejected; the current directory, and PATH
  Entries (such as `node_modules\.bin`, `.venv\Scripts`) located within the workspace root or the current directory (after resolving the link by realpath), are not
  `<name>`,`<name><PATHEXT extension>`,`<original word><PATHEXT extension>` These files (not counting directories). Reject as long as it exists, regardless of whether it is there PATH Where is it ranked?
  Candidate files are probed one by one with lstat, directories are not enumerated, and case and 8.3 short names are matched by the file system according to the same rules as CMD. Absolute PATH outside workspace
  The directory belongs to the user's own environment and is equally trusted as PATH lookup under POSIX. `dir` and `type` are built-in commands and are not affected by files with the same name.
- **Path Parameters**: Double slashes such as `\\`, `//` (UNC, `\\?\`, `\\.\`) or `\??\` prefix will be rejected (will trigger network authentication or bypass path resolution);
  If the primary name of any path component (segmented by `\ / :`) is a device name (CON, PRN, AUX, NUL, COM0-9, LPT0-9, CONIN$, CONOUT$, CLOCK$), it is rejected.
  `type con` will hang waiting for input.

Those determined to be read-only return the same read-only capabilities as Bash: Plan release, Build/Edit approval-free, `ToolCallStarted` report
`readOnly=true`. The rest are still non-read-only, `system` Side effects: Build/Edit requests approval, Plan rejects (the complete command allow cannot cross Plan).
The side-effect capabilities of `ToolCallStarted` must carry the same shell context calculation to avoid marking the approved CMD as read-only again.

`Bash` can only be parsed safely if the AST is parsed, and the parameters, assignments and redirections of each simple command pass
readonly policy, and there is no unsupported dynamic structure such as command substitution, the runtime capability will be downgraded to
`readOnly=true`, `sideEffectScope="none"`, `riskLevel="low"`, `needsApproval=false`.
plan mode will therefore only automatically allow this type of Bash; other Bash will still be hard rejected according to plan mode's non-read-only tools.
For specific rules on command-level parameters, wrappers, pipes and command chains, see
[AST Permission Semantics](../../../bash-tool-ast-permission-semantics.md). For file viewing, `Read` is preferred.

`sed` only opens two complete script subsets: `-n` with printing of `p`, `Np`, `N,Mp` (can bring files), and
Standard input replacement for `s/pattern/replacement/flags` without a file argument. The numeric address is a positive integer, print command
Semicolon concatenation is available; substitution is only allowed `/` delimiters, limited escapes, and `g/p/i/I/m/M/single1–9` logo.
Options must precede the script, and only quiet, extended regex, POSIX, and zero-separated options are supported; replacement does not accept quiet/zero-separated options.
`-e`/`-f`/`-i`, unknown options, option parameters after scripts, control characters, extra instructions, and execute/write flags do not grant read-only status.
Reuse AST argv to check all arguments and complete scripts; pipelines, command chains, and supported wrappers use the same strategy.
Both old `mode=plan` and standalone `planEnabled=true` inherit non-read-only rejection; project allow cannot bypass Plan.
Sed that exceeds the subset will be converted to approval by default in ordinary Build; other modes and explicit authorization after Plan is closed will follow the original rules.
Existing security parameters for commands such as `cat`, `grep`, etc. continue to be valid. The permission service, execution end and display layer do not add sed special penalties.

2026-11-14 Add the list to the compressed package to view (`unzip -l/-v/-t`, `unzip -Z`, `zipinfo`, `tar -t`), Windows query
(`dir`, `findstr`, `where`), `whereis`, `iconv` (without `-o`), `xxd` (single file), `command -v/-V`,
As well as `git --version`, `git ls-tree`, `git log --follow/-L` and `git grep -r/-I`, etc. These patterns are released under Plan,
Approval is also exempted under Build; decompression, writing output files, and executing programs are still treated as non-read-only. tar archive name with colon
(including Windows drive letter) requires `--force-local`. `tar`, `unzip`, `zipinfo`, `iconv`, `xxd`
Unquoted wildcards are not considered read-only (the expanded filename may become an option or output file). See [AST Permission Semantics](../../../bash-tool-ast-permission-semantics.md) for rule by rule.
`cmd`/`legacy-shell` does not use this list and is determined separately by the CMD read-only policy (`bash-cmd-readonly-policy.ts`, only dir, type,
findstr, where, git); among them, git reuses `isGitReadOnlyCommand` in this list, so this new form of git will also take effect under CMD.
Other new commands such as unzip, tar, iconv, xxd, etc. only take effect for POSIX dialects such as Git Bash.

## Cross-platform requirements

PixCode can't just implement POSIX Bash:

- Windows requires a cmd adapter; the Bash tool can best-effort use an installed and detectable Git Bash, but the user should not be required to install Git Bash.
- The Bash tool always passes the `command` provided by the model as a shell command to the execution adapter; if the internal hooks/runner needs to be executed without a shell, directly use the argv mode of `ExecutionPort` without going through the Bash tool.
- Working directory changes, environment variables, path escapes, `.cmd`/`.exe` searches, signals and TTYs are all capable of detection.
- Sandbox, permissions and output truncation interfaces must be decoupled from specific shells.

Windows implements minimum compatibility rules for adapters:

- PixCode on Windows must not require users to install Git Bash, MSYS2, Cygwin or WSL in order to run the built-in Bash tool.
- `ExecutionPort`'s internal `argv` mode must parse `PATHEXT` on Windows, supporting `pnpm` / `npm` / `npx` shims that are only exposed as `.cmd` on PATH.
- Windows `PATH` splits by `;`, removes the double quotes at the beginning and end of the entry (for example `"C:\Program Files\Git\cmd"`), and skips empty entries; Git Bash finds that it shares this splitting contract with automatic git. Entries containing `;` in quotation marks are still separated at `;`, which is not supported.
- Git Bash discovers and reuses Node-only shared implementation: retain the fixed directory/PATH order and traverse all Git candidates; continue the subsequent installation if the previous one does not have a matching Bash. If not found, supplement the system directory, Git installation root variable, official installation record (including WinGet/Chocolatey installation version), Scoop root/config/shims clue and Chocolatey PortableGit tool root. Files and installation records are read asynchronously; a new root verification Git for Windows layout is added, agent scripts or Bash are not executed, and `bash.exe` is not searched for other distributions. For the discovery scope and error rules, see [Bash Effective Shell Snapshot](../../../../../../docs/runtime-tools/bash-effective-shell-snapshot.md#bash-effective-shell-snapshot).
- Continue to use `spawn(file, args, { shell: false })` when parsing to native executable files such as `.exe` / `.com`.
- May not be spawned directly when parsing into `.cmd` / `.bat`; must be executed explicitly via `ComSpec` or `cmd.exe`, preserving timeout, cancel, stdout/stderr, trace and output budget behavior. Parameters must be escaped according to `cmd.exe` rules, covering special characters such as spaces, double quotes, pipes, redirections, parentheses, `&`, `^` and `%`.
- `shell` mode uses the `ComSpec` / `COMSPEC` in the environment by default on Windows, and falls back to `cmd.exe` when missing; on non-Windows, keep the Node default shell.
- The Windows `Bash` tool can best-effort use an installed and detectable Git Bash on the internal execution path of `command.shellProfile === "posix-bash"`. Git Bash is still an optional capability: if it cannot be parsed, the selection is `dialect=cmd`, `path=ComSpec ?? "cmd.exe"`, the display name is `cmd.exe` (from 2026-11-17, originally `legacy-shell` / `system shell`), and the execution still goes through `ComSpec` / `cmd.exe`.
- Windows `Bash` tool accepts internal shell override injected by PixCode runtime settings. Valid user configuration overrides take precedence over automatic Git Bash detection.
- PixCode does not add a new Git Bash path environment variable, nor does it set up a Windows startup gate. The missing Git Bash is a fallback condition, not a startup failure.
- Generic `ExecutionPort` shell mode continues to use `ComSpec` / `cmd.exe` on Windows; Git Bash autodetection and shell override only works with `command.shellProfile === "posix-bash"` created by the Bash tool.
- The internal `env.set` and `env.unset` of `ExecutionPort` must be processed according to case-independent rules on Windows to avoid passing in duplicate keys such as `PATH` / `Path` at the same time.
- Warehouse development scripts must not rely on POSIX-only commands such as `rm -rf`; use Node scripts or cross-platform packages when you need to delete the build directory.

## ExecutionPort v1 contract

### Bash output path preparation

The product assembly entry injects the optional `bashOutputTempDir` into the adapter, first in the private part of the system temporary directory
`pixcode-bash-<Random identification>/<session>/<tool>-stdout.log` Create and open named files.
When the directory is unavailable, the original `outputRootDir` is reused, including custom storageRoot; adapters that do not inject this option maintain the original behavior.
For the specific downgrade error set and retention rules, see the root directory `docs/tmpdir-storage-paths-spec.md`.

```mermaid
flowchart LR
    A[Prepare Bash output] --> B{tmp file opened successfully}
    B -->|Success| D[actual path, file object and encoding]
    B -->|Directory unavailable| C[original storageRoot file preparation]
    C --> D
    D --> E[Record the background path and start the command once]
    E --> F[stdout/stderr write directly to the same fd]
```

The actual path is determined after preparation, and then the execution link is passed in; the file is not opened again in the transfer background. Cancellation or closure during preparation period subject to release
This file cannot start child processes. The initialization snapshot and startup script still use the original root directory; the search for shell and watchdog does not change.
Temporary output will not be archived or deleted in batches when the adapter is closed, and will be subject to system cleanup; App storage usage will not be counted in tmp for the time being.

`Bash` does not call `child_process` directly. All child process side effects must converge to the `ExecutionPort`, with the adapter taking care of platform differences, process lifetime and output budget.

Input semantics:

| Field | Description |
| --- | --- |
| `command.mode = "shell"` | The execution mode used by the Bash tool. The `command` provided by the model is executed as a shell command |
| `command.mode = "argv"` | The internal execution mode of ExecutionPort. Available in hooks, configuration runners or subsequent non-model calls, not exposed to Bash tool schema |
| `cwd` | Bash tool must pass in the absolute path parsed by session cwd; it is not allowed to receive cwd from tool input, and the adapter is not allowed to implicitly fall back to the current directory of the host process |
| `env` | Bash tool does not receive env overlay from model input. The handler fixedly sets the session ID and session workspace root variables (see above), and the rest inherits the default policy. ExecutionPort still reserves this field for internal calls, and the adapter is responsible for Windows environment variable case differences |
| `timeoutMs` | Single execution timeout of ordinary `run()`; Bash background lifecycle will interpret it as the frontend waiting budget and clear it when the background commits |
| `signal` | Cancel the signal. Cancellation must enter the structured `cancelled` state and trigger a process tree cleanup |
| `sandbox` | sandbox policy request. The first version can be no-op, but the fields must run through trace and audit |
| `outputLimit` | generic execution still relies on stdout/stderr dual stream budget; Bash uses a single combined output budget, the runtime checks a soft threshold strictly greater than `5GiB` every 5 seconds, and the normal frontend retains the complete file. Only return the prefix after exceeding the inline budget and mark it as `truncated` |
| `onEvent` | Streaming event callback, Bash covers `started`, `progress`, `completed`, `failed`, and does not generate chunk-by-chunk events; general execution retains `stdout`/`stderr` |
| `close()` | Optional adapter lifecycle method. Called when the host app/session is closed normally; efforts must be made to cancel and clean up the foreground/background shell process tree still held by the adapter |

Backend and large output strategy:

| scene      | Behavior                                                                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend Bash | The default waiting budget is `120000ms`, and the default maximum value is `600000ms`; eligible commands are submitted as background tasks after reaching the budget, and commands with the first token `sleep` return structured `timed_out` (the model sees `Exit code 143` and a timeout line); the outer timeout of the tool executor only retains the cleanup grace period |
| Background Bash | `run_in_background=true` submits the background immediately after the process starts successfully; regardless of whether `timeout` is explicitly passed in, the submission action must clear the foreground deadline and unbind the parent turn abort. The foreground budget cannot be mistaken for the background task life |
| Large output | Bash's default inline limit is `30000` bytes, `BASH_MAX_OUTPUT_LENGTH` is parsed according to decimal `parseInt`, illegal or non-positive numbers fall back to `30000`, and the maximum is `150000`; ordinary front-end retained file retains the complete original output and returns the observed size when reading |
| Background events | Background task startup, status update, and completion must be converted into session events. TUI/GUI only consumes session events and does not directly read the internal state of the adapter |
| Model notification | Background task completion events only inject short notifications and log paths; the original log is left in the output file, and the model can obtain it through `Read` when needed |
| compact | The original log of the background task does not enter the model message body to prevent compact from writing long logs into the conversation context; compact only retains short notifications, event projection views and artifact references |
| resume | The first phase only restores the persisted background task information in events and messages; if the process belongs to the memory task of the previous CLI process and cannot be reconnected, it must be regarded as lost/orphaned in product semantics and can still be controlled without pretending |
| shutdown | When the host app/session is closed, `ExecutionPort.close()` must be called first. The adapter needs to try its best to stop the foreground/background process tree that it pulled up and can still be traced, and then release the internal state; only old processes that cannot be reconnected are allowed to be completed `lost/orphaned` |

UI/PixCode app-server background task panel contract:

- core must use `BackgroundTaskStarted`, `BackgroundTaskUpdated`, `BackgroundTaskCompleted` as the only UI notification entry for background Bash. The payload contains at least `taskId`, `terminalId`, `status`, `cancellable`, `pid`, `stdoutBytes`, `stderrBytes`, `stdoutTail`, `stderrTail`, `outputPath`, `outputBytes` and `outputTruncated`.
- TUI, GUI, and PixCode protocol clients do not read the `ExecutionPort` internal map; they only maintain session event projections and display tasks running with `cancellable=true` as stoppable background terminals.
- kill/cancel is an explicit user action, not a permission approval; upon clicking kill, the UI invokes session-layer `cancelBackgroundTask(taskId)`, core calls `ExecutionPort.cancelBackgroundTask`, and emits `cancelRequestedAt` updates and final completed/cancelled/lost events.
- PixCode app-server compatibility layer maps background tasks to standard `tool_call` / `tool_call_update`, while exposing `taskId`, `terminalId`, `cancellable` and extension method `pixcode.dev/backgroundTask/cancel` in `_meta["pixcode.dev/backgroundTask"]`. The PixCode protocol client that does not understand the extension can still display the long task status, and the client that understands the extension can implement the background task panel and kill button.
- The TUI compatibility layer retains the `backgroundTerminals` screen state and `cancelBackgroundTask(taskId)` callback interfaces; specific shortcut keys, pop-up windows or side panels can evolve independently without changing the core event contract.
- prompt/stall notifications are background task status updates and do not require user confirmation by default. Only enter the natural language confirmation process when user selection is required, and do not require users to enter shell commands.

### Bash timeout / background lifecycle

Bash uses a dedicated lifecycle capability and does not change the generic `ExecutionPort.start()`. The default value is determined by bootstrap
Parse and inject runtime from the runtime environment:

- `BASH_DEFAULT_TIMEOUT_MS` is parsed according to decimal `parseInt`; it takes effect when the result is a positive number, otherwise it is used
  `120000`.
- `BASH_MAX_TIMEOUT_MS` is parsed in decimal `parseInt`; used when the result is a positive number
  `max(configuredMax, default)`, use `max(600000, default)` when missing or illegal.
- The effective front-end budget for a single call is
  `Math.min(input.timeout || defaultTimeoutMs, maxTimeoutMs)`.

```text
spawning
  |-- abort / spawn failure --> terminal (no task id)
  |-- explicit -------------> COMMIT_BACKGROUND
  |-- eligible foreground --> running -- complete --> foreground result
  |                                  \-- deadline --> COMMIT_BACKGROUND
  \-- first-token sleep ----> running -- deadline --> timed_out / kill (exit code 143)

COMMIT_BACKGROUND
  state CAS -> clear deadline -> detach parent abort -> register adapter task
  -> root shell exit => completed (stop polling, don't wait for descendants)
  -> task stop | adapter close | persisted-limit event | periodic observer

subagent_child owner constraints
  -> default 3600000ms max runtime | owner subagent cancellation
```

`RuntimeTaskRegistry` continues to be only responsible for task projection, stop routing and notification; process deadline, abort and
Background commits are held by the Bash lifecycle within the execution adapter. "Detachment" after commit only refers to
After breaking away from the current foreground deadline and parent turn, the process is still owned by the current adapter/session. for
`subagent_child`, also comply with the owner life cycle: background Bash defaults to the longest running time
`3600000ms` (can be overridden by internal subagent runtime configuration), clean up when owner subagent is cancelled, it is still running
The background Bash;owner normally completes itself without terminating the submitted task.

Close semantic supplement:

- The `Bash` tool does not hold child process handles directly; shutdown responsibility still resides in `ExecutionPort`.
- `PixCodeApp.close()`, PixCode app-server `closeSession`, TUI switching session, app cleanup after CLI `--prompt` is completed, are all legal calling points of `ExecutionPort.close()`.
- When the CLI process receives the shutdown signal, it must also take the same cleanup link:
  - `SIGINT` and `SIGTERM` are registered on all platforms.
  - POSIX platform additionally registers `SIGHUP` to cover terminal shutdown or parent shell exit scenario.
  - The signal handler must first cancel the current prompt/turn, then call `close()` of the current app, and finally exit the process according to signal semantics.
  - cleanup must be idempotent to avoid signal handler and normal `finally` double closing the same `ExecutionPort`.
- `ExecutionPort.close()` needs to be overridden at the same time:
  - The foreground command being executed.
  - Tasks that are backgrounded and still controlled by the current CLI process.
  - "Host is exiting" scenarios other than output limit / timeout / user cancel.
- The adapter should first take the structured cancel/terminate path, and then fallback to the platform-related process tree for kill; it cannot just discard internal references and leave the detached shell to continue running.
- Bugfix record: `ExecutionPort` uses detached spawn/independent process group on POSIX in order to terminate the entire command process tree through negative PID; if the CLI exits in a path without signal cleanup, the OS will not automatically kill the process group, and long-running child processes such as `npm dev`, Vite, Node server, etc. will continue to survive. Therefore `detached` must be paired with the global shutdown cleanup.

### Child process diagnostic log

System-side records (Task Manager, Windows Resource Exhaustion Event 2004, etc.) only recognize pid. In order to take up memory or CPU
In response to the specific tool call made by the process, Bash writes two structured records at the info level in the CLI log:

| event | write timing | field |
| ---------------------------------- | ------------------------------ | --------------------------------------------------------------------------- |
| `tool.bash.process.started` | After child process spawn (foreground and background) | `toolCallId`, `pid`, `runInBackground` |
| `tool.bash.process.exited` | The foreground command ends | `toolCallId`, `pid`, `exitCode`, `signal`, `durationMs`, `executionStatus`, `timedOut`, `cancelled` |
| `background_task.tracking.terminal` | The command that has been transferred to the background ends (existing log) | Add `toolCallId`, `pid`, `exitCode`, `signal`, `durationMs` to the existing fields |

pid is the root process of adapter spawn: on POSIX it is the shell started by `-c` (also the process group id); on Windows it is
Git Bash's `bash.exe` or `cmd.exe` shell, the command itself is its descendant process and needs to be mapped according to the process tree.
The log does not write the command text, and the command is still only in trace/transcript.

When the background is explicit (`run_in_background: true`), the adapter submits the background in the `started` event, and then
The event is no longer forwarded to the handler, so this startup log is used by the handler after getting the `backgrounded` result.
`task.pid` is rewritten; `auto_on_timeout` has received `started` in the foreground stage, and only one is written for the same call.

## Phased goals

PixCode's Bash v2 is rewritten according to this project's `ExecutionPort`, session event, permission service and adapter boundaries. It is forbidden for `BashTool` to directly hold child processes, file descriptors, terminal status, or permission rule implementations.

In the first stage, we first supplement the runtime capabilities of long tasks and large output:

- progress: wait ~2 seconds and read up to 4 KiB at the end every 1 second, counting the last 5 rows, 100 row preview and total rows.
  When the whole file falls into the tail read, it is counted directly. Otherwise, it is estimated according to the original byte ratio and keeps the estimated value from falling.
  The same Node process/internal cycle shares the progress interval; it is subscribed after about 2 seconds, read at the end of the next tick, and released when the last subscription exits.
  Slow reads do not overlap and do not block other tasks; final state/background handover rejects late results. The size of watchdog is still managed on a per-task basis.
  ExecutionEvent -> ToolCallProgress -> V4 ToolCallRow.outputPreview -> Execute renderer;
  Desktop continuous and mobile replayable reuse existing respective channels; background handover or final state clear preview.
- direct file output: The child process directly writes the same canonical file; no collector, WriteStream or data listener.
  Generic argv/Hook is still dual pipe. Windows uses "w" per host, POSIX append/no-follow, and the path is only opened once.
- lifecycle: root exit reads bounded and settles immediately; does not wait for pipe EOF or descendants, and does not kill descendants on normal exit.
  Stop/abort/hard timeout/overlimit reuses the platform to kill the tree when the task is alive; stops the watchdog after the final state and does not take over the descendants again.
- output limit: Both front and backends check strict size > 5 GiB every 5 seconds, terminate the process tree and return canceled, 137,
  output_limit and `Command killed: output file exceeded 5GB`. There is no hard disk truncation or make-up judgment when exiting.
- foreground retention: The final stdout default header read is 30000 bytes (the maximum configuration is 150000). Ordinary large output reserved
  For full files, the model gets bounded header summaries, full paths, and observation sizes; 64 MiB truncation is no longer performed.
  Small output and overflow files in the foreground will be cleaned as much as possible; files will be retained in the background. Bash ignores maxArtifactBytes.
- stream artifact identity: only generates canonical output path, compatible with stdoutPersistedOutputPath;
  Do not expose the second stderr path.
- Background notifications: Background task startup, pid update, completion, failure, timeout, cancel, and output limit must be converted into session events, and TUI does not read the internal state of the adapter. After the Bash background task is completed, it must also enter the pending notification queue and inject `<task-notification>` before the next model request to let the model know that the output file can be opened with `Read`.
- background panel: core reserves background terminal projection and cancel interface for UI; PixCode app-server is carried by standard tool_call + pixcode meta, and TUI is carried by screen state + callback.
- Prompt stall detection: When the background task output does not increase for a period of time and tail behaves like an interactive prompt, a blocked/stalled notification needs to be issued to prompt the model to use non-interactive parameters or pipeline input instead.

The second phase adds shell policy capabilities:

- readonly analysis: `isReadOnly` and `isConcurrencySafe` must be dynamically determined by the command analysis results and are no longer fixed to false.
- command parser: compound command must be split into subcommands; fail closed to ask/deny when it is not parsable, contains command substitution, dangerous redirection, or has too many subcommands.
- prefix permission: supports exact, prefix, and wildcard rules, and prohibits the generation of wide allow rules for bare shell, sudo, env, xargs, and interpreter eval commands.
- Sandbox decision: Whether the sandbox is enabled, whether it is bypassed, and why it is bypassed must be recorded in trace and tool results; when the adapter does not support it, it must expose the unsupported/no-op status.
- Command semantics: Common commands such as git, sed, jq, find, rg, etc. require special rules to avoid disguising high-risk operations as read-only commands.

The third stage adds interactive terminal:

- Process session: Long tasks return a process id that can continue to interact, and support subsequent write stdin, poll output, and terminate.
- PTY support: supports TTY, window resize, stdin close, and retains non-interactive fallback.
- durable resume: Background task status must be durable; old processes that cannot be reconnected must be displayed as lost/orphaned.
- token-aware truncation: The model-side results adopt the head+tail or middle omission strategy to record the original bytes/tokens and omitted bytes.
- cross-platform decode: Windows codepage, UTF-8 boundaries and binary/image output require unified decoding and content type judgment.

Output semantics:

| Field | Description |
| --- | --- |
| `status` | `completed`, `failed`, `timed_out`, `cancelled` or `spawn_error` |
| `exitCode` / `signal` | The actual exit status of the child process. Non-zero exit codes do not throw exceptions and are interpreted by the caller according to tool semantics |
| `stdout` / `stderr` | Each output contains `text`, `bytes`, `truncated` and an optional artifact reference |
| `durationMs` | The elapsed time from the spawn request until the process completes or is cleaned up |
| `error` | Only used for structured errors such as startup failure, sandbox failure, unrecoverable I/O exceptions, etc. |

The scope of the first phase of implementation:

- contracts defines the `ExecutionPort` runtime contract.
- adapters provide Node.js `spawn` implementation, covering shell mode, internal argv mode, cwd/env overlay, streaming, timeout, cancel, output truncation and non-zero exit codes.
- app/session lifecycle needs to explicitly call `ExecutionPort.close()` to include the normal shutdown of CLI/TUI/PixCode app-server into the shell cleanup link.
- The core `Bash` handler only depends on `ExecutionPort` and no longer directly imports `child_process`.
- The first version of background task provides memory status by `ExecutionPort.start/getBackgroundTask/cancelBackgroundTask`; sandbox profile and large output artifact store retain interface fields, and will be later accessed by `ShellExecutionService` / `TaskOutputStore`.
- The first version of TUI displays the current number of running background terminals, maintains cancelable status and tail preview, and automatically updates through session events when background tasks are completed.
- The first version of PixCode app-server converts background tasks into displayable tool calls and supports manual stopping by the client through `pixcode.dev/backgroundTask/cancel`.

## Checksum error

Critical failure path:

- The command cannot be parsed.
- The command is too complex to be analyzed statically.
- The command contains command injection risk.
- The readonly judgment failed and further permissions are required.
- Windows UNC path or suspicious path.
- High-risk combinations such as compound `cd` plus `git`.
- sandbox violation.
- timeout.
- User interruption.
- Child process failed to start.
- A non-zero exit code and a semantic error.
- The output is too large and needs to be removed.

These errors should be raised through structured types such as `ShellExecutionError`, `ShellPermissionError`, `ShellTimeoutError`, `ShellInterruptedError`, etc.

## PixCode design conclusion

File mutations must preferably use dedicated tools:

- Use `Read` to read files, do not use `cat`, `head`, `tail`, base64 or scripts to bypass the model visible content contract.
- Prioritize using `Edit` or `ApplyPatch` to modify existing files. Do not write Python, Node, sed, awk, perl, PowerShell or shell redirection scripts in `Bash` to replace the file content.
- Create or completely rewrite files using `Write`; file changes via `Bash` are only allowed if the user explicitly requests a batch script, or if the formatting/generating class commands are naturally done by the project tool.
- When `Edit` fails due to `old_string` matching, the model should re-read the relevant range, expand the context, use `ApplyPatch`, or report ambiguity to the user; it should not write its own scripts for heuristic replacement.

`Bash` should not fall directly into business logic. The first version is recommended to be split into:

- `BashTool`: schema, prompt, permission entry, result serialization.
- `ShellExecutionService`: life cycle, progress, timeout, cancel, background task.
- `ExecutionPort`: cross-platform process execution adapter.
- `SandboxPort`: sandbox decision and execution wrapper.
- `CommandAnalysisService`: read-only judgment, dangerous command identification, permission matcher.
- `TaskOutputStore`: large output, background output and artifact references.

Minimum test set:

- Read-only commands are automatically allowed or executed with low privileges.
- Write command triggers ask.
- deny rule takes effect on compound command.
- timeout and cancel.
- Large output drop plate.
- background tasks are resumable and notifiable.
- sandbox override requires permission.
- Unit tests for Windows paths and shell adapters.
