# 09 · Hooks

Hooks are local programs that run on session or tool events and can log events, supplement context, or block calls. User configuration, project configuration, and plugins may all provide Hooks; project Hooks require additional trust.

## Events and minimum configuration

Supports `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure`, `Stop`.

Each tool call generally only runs one of `PostToolUse` and `PostToolUseFailure` (if an error occurs in the step after the Hook is run, `PostToolUseFailure` will be run again). `PostToolUseFailure` is run when the tool result is an error, such as Bash non-zero exit, timeout, or MCP returning `isError`. At this time, the `error` of stdin is the error text seen by the model, without `tool_response`. If grep, rg, etc. exit 1, it means there is no match, it is not an error, and `PostToolUse` is still running.

Enable it explicitly in the run configuration:

```json
{
  "hooks": {
    "enabled": true,
    "events": {
      "PreToolUse": [
        {
          "matcher": "Bash",
          "hooks": [
            {
              "type": "process",
              "command": "node",
              "args": ["/absolute/path/to/guard.mjs"],
              "timeoutMs": 10000
            }
          ]
        }
      ]
    }
  }
}
```

This example requires an external Node. `guard.mjs` reads stdin JSON, the following example is used to verify the reject path, which will reject all matching Bash calls:

```js
let input = "";
for await (const chunk of process.stdin) input += chunk;
const event = JSON.parse(input);
if (event.hook_event_name === "PreToolUse") {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: "Bash is prohibited for this test.",
      },
    }),
  );
}
```

This is an example of a Hook protocol, not a complete security strategy. Other tools may still produce file or network side effects.

## Project Hook Trust

Hooks placed in the project running configuration are not trusted by default. Turning on `hooks.enabled`, opening a project or using yolo will not automatically trust it.

```sh
pixcode hooks trust review --workspace /absolute/path/to/project --json
pixcode hooks trust grant --workspace /absolute/path/to/project --hook-digest SHA256_FROM_REVIEW
pixcode hooks trust status --workspace /absolute/path/to/project --json
pixcode hooks trust revoke --workspace /absolute/path/to/project --hook-digest SHA256_FROM_REVIEW
```

Review the command and source first, then use the digest returned by review. When you need to batch authorize the current statement, use `--all-current --bundle-digest SHA256_FROM_REVIEW`; do not omit the digest bound to the current content.

```text
Discover the project Hook → Untrusted, skip execution → review → grant
→ The next natural event can be executed
claim changed → digest changed → untrusted again
```

Trust binds workspace identity and claims content. The skipped SessionStart will not be rerun in the current task, and a new session will be created during verification. If the trust storage is damaged, it will fail closed, and `status` will return the reason; first back up and restore the storage according to diagnosis, and do not regard the damage as "authorized".

## Input, output and errors

stdin contains the event name, session, working directory, and related tool information; the compatibility field may contain both camelCase and snake_case. Only the fields required for the current event are read.

Synchronous `PreToolUse` returns `allow`, `ask`, `deny`, `updatedInput` and `additionalContext`. Exit code `2` expresses blocking; other failures, timeouts, and illegal output generate diagnostics, and all exceptions cannot be reliably rejected. Multiple Hooks need to check the final results through event records.

`type: "command"` supports shell commands and asynchronous execution. The background output of `async: true` cannot be used to synchronously block or rewrite this tool input; use synchronous Hooks when these functions are needed. The unit of `timeoutMs` is milliseconds, and the unit of compatible field `timeout` is seconds.

The matcher is not always regular: `Write|Edit` takes the exact tool name list; only enters regular matching when other regular syntax is included. The matching objects of events are different. Tool events match the tool name, and SessionStart matches the startup source.

Plugins can also contribute executable Hooks. When troubleshooting, check both the plug-in activation status and the Hook source; do not infer that all plug-in Hooks are turned off just based on the switches in the user configuration. The batch task should log the actual loaded claims and trust status.
