# 02 · Command line reference

## Commonly used entrances

```sh
pixcode
pixcode --prompt "Task Description" --cwd /absolute/path/to/project --mode yolo --json
pixcode doctor --json
pixcode skills list --json
pixcode commands list --json
pixcode plugins list --json
pixcode hooks trust status --workspace /absolute/path/to/project --json
pixcode update --check
pixcode update
```

Enter TUI without parameters. `--prompt`/`-p` must have non-empty text; do not treat `-p` as a switch without a value, nor use bare positional arguments in place of prompt. `app-server` is the protocol service entrance, not an ordinary question and answer command for batch tasks.

`pixcode update` updates only an installer-managed CLI distribution under `~/.pixcode/runtime` (override with `PIXCODE_DIST_HOME`). `--check` reports the installed and latest versions without writing files. The in-session `/update` command defaults to install; `/update check` is the check-only path. Source checkouts and the Desktop-bundled Agent are not self-updated and report that Desktop or the CLI installer owns the update. Source Server installations use the separate Server CLI `update` command against `~/.pixcode/server`.

## Parameters

- `--cwd <path>`: The effective working directory of this call, used for project configuration, skill discovery and session ownership.
- `--mode plan|build|edit|yolo|guarded`: Explicitly specify permission mode. `--prompt` defaults to `yolo`; older builds may be missing guarded.
- `--attach <path>`: Add local attachment, repeatable. Actual media support is also limited by the selected model.
- `--resume <sessionId>`: Resume the specified session; `--continue`/`-c` restore the most recent session in the current directory. The two are mutually exclusive.
- `--target <objective>`: Set or advance the session target, mutually exclusive with `--prompt`; use `--target-replace` to replace an existing target.
- `--disallowed-tools <names>` / `--disallowedTools <names>`: Remove the entire tool in this run, separated by commas or spaces; not persisted. `Bash(git *)` still removes the entire `Bash`, not the command matching rules.
- `--json`: Output JSON when the command supports it; not all subcommands or error paths return JSON.
- `--output-format text|json|stream-json`: Controls the output of normal prompt, taking precedence over `--json`.
- `--workflow-mode disabled|onDemand|alwaysOn`: used in current source code for prompt, target and TUI; default `disabled`. Older builds may reject this parameter.
- `--memory-bench`: only used with `--prompt`, turns on automatic memory retrieval and waits for the retrieval to end; memory must be enabled first.
- `--total-tokens-reminder on|off`: used for prompt, target and TUI, default `off`. After opening, there is a fixed token budget line at the end of the system, and a reminder of the remaining amount is attached when collecting input attachments; only the reminder is controlled, and the actual usage is not limited. Valid only for this startup, does not write to the session, `app-server` rejects this parameter. `--resume` / `--continue` Restored session, system follows prompt snapshot: session written when closed will not have budget line before next compression or model change, session written when opened will retain budget line before then; remaining amount reminder is collected according to this parameter.
- `--agent-always-background on|off`: used for prompt, target and TUI, default `on`. When it is opened, the Agent tool does not have the `run_in_background` parameter, and the subagent always runs in the background, and the results are sent back in subsequent rounds through completion notifications; when it is closed, it returns to the optional `run_in_background`, and when it is omitted, it runs in the foreground. It is only valid for this startup and does not write to the session. `app-server` rejects this parameter; the root session created by the model using CreateSession in the same process does not inherit it and is enabled by default. For rules, see [07-subagent.md](../design/v2/tool/07-subagent.md) "Current Implementation of PixCode". Regardless of the switch value, `--prompt` and `--target` will wait until the background work (Agent, Bash, workflow) ends and the notification round is completed before outputting the results and exiting. There is no timeout, see [Automation](13-automation.md).
- `--browser-use=headless`: Explicitly enable CLI-managed headless browser; the browser can be specified with `--browser-executable <absolute-path>`. The latter cannot be used alone.
- `--browser-state <path>`: With `--browser-use=headless`, a read-only Playwright storage state login state file is injected into the browser context of each session; the relative path is resolved according to the startup directory. Automatically load `~/.pixcode/cli/browser-state.json` if not passed (when it exists), `--no-browser-state` turns off default loading. Files can be generated with `playwright open --save-storage <file> <url>` on closing the window after login; login changes during the session are not written back to the file.
- `--locale auto|en-US|zh-CN`, `--no-color`, `--verbose`: language, color and additional diagnostics.
- `--version`/`-v`: version; `-v` is not verbose.

The plug-in command also supports `--scope`, `--available`, `--all`, `--keep-data` and other options, see [Plugin](10-plugins.md). `--force-mcs` is a special diagnostic option for the Anthropic interface, not a general evaluation switch.

Do not use `--print`, `--model`, `--settings`, `--max-turns`, `--allowed-tools` or `--permission-mode` which are not supported by the parser. If a running time limit is required, it is controlled by the evaluation process manager. There are no CLI token or round budget parameters other than `--total-tokens-reminder` which only controls reminders, don't make this up.

## JSON and streaming output

The JSON example of a normal prompt only shows the structure, and the specific fields can change with the construction:

```json
{
  "sessionId": "sess_example",
  "traceId": "trace_example",
  "response": "ready",
  "eventCount": 4,
  "projection": { "status": "idle", "turnCount": 1 }
}
```

`stream-json` is NDJSON: output events line by line, and output the result line of `type: "result"` at the normal end. `JSON.parse` line by line, do not treat the entire file as a JSON object. When encountering unknown event types, the original records should be retained; do not judge success based on the fixed number of events.

Local commands such as `--prompt "/help"` can return text in advance. Even if `--output-format json` is passed, it does not mean that there will be a normal prompt result structure. Such calls can only verify that parameters are accepted, not the full output protocol.

stdout saves business output, stderr saves diagnostics separately. The exception path may only be stderr; check the process exit status first, then parse the result. The successful completion of the process does not mean that the task score is passed. It must be combined with tool execution, file products and independent judgment results.

## Exit and Cancel

Exit code `1` is returned for common parameters or runtime errors; successful entry usually returns `0`. Signal cancellation should record the original exit code, signal and timeout flag, and do not just normalize it to "no output". Permission denials may continue one round after tool errors are handed to the model, so tool failures cannot be detected solely by process exit codes.

See [sessions](06-sessions.md) for the end semantics of recovery, goal, and background workflows.
