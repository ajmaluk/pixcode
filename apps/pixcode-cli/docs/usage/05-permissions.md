# 05 · Permissions

Specify `--mode` explicitly when starting non-interactive tasks, and do not rely on user configuration or interactive terminal defaults. `--prompt` uses `yolo` by default.

## Schema semantics

- `plan`: restricts ordinary writing and command execution, mainly used for analysis. It is not an OS-level read-only sandbox; the current implementation also allows for partial non-destructive MCP and session control capabilities.
- `build`: Regular writing and tools with side effects usually require approval.
- `edit`: Editing of workspace files is usually exempt from approval, and the rest follow the build judgment.
- `yolo`: Common tools skip permission prompts, suitable for isolated unattended tasks.
- `guarded`: current source code support. A relaxed policy is adopted for ordinary calls, and dangerous commands still need to be approved one by one; the "automatic approval" mode is not suitable for unattended tasks. Older builds may not support it.

`auto` is an internal reserved value and is not available in CLI automatic mode.

## Why yolo may still reject

Tool-level interaction requirements, `alwaysAsk`, independent Plan state, workspace Hook trust and Hook interception all have their own rules. Yolo cannot be reduced to "any code is executed unconditionally". Ordinary deny/allow rules in the configuration also do not replace operating system isolation.

```text
Tool is not registered → cannot be called
The tool has been registered → Verification and permission determination → allow / ask / deny
ask + no approval client → tool failed
allow + Hook blocking → tool failed
Successful execution → still need to verify the task product
```

This diagram illustrates user-observable results and does not represent a strict calling order for each check internally. For details, please refer to [Permission Service](../../packages/core/src/permission/service.ts) and tool executor.

## Verify permissions

Test Read, Write, and Bash with disposable directories. For ordinary built-in file tools, plan should deny writing and edit can write files; build's write approval may fail in a clientless prompt. When using custom tools, plug-ins, or MCPs, their capability statements and permissions rules must be verified respectively.

When approval is required but prompt does not have an approval client, the tool is rejected and the model receives `PixCode requested permissions to use <Tool>, but you haven't granted it yet.` (Write / Edit write `…to write to <file_path>…`); in guarded mode, this call fails directly with the error `No permission client configured`. In both cases, check the current mode and whether the tool requires interaction. Don't just solve it by repeating the prompt model. Remove unnecessary interactive tools, or choose an interactive portal with an approval client.

The model may continue to answer after tool rejection, or the process may return `0`. Also inspect streaming events, tool results, and file artifacts. When you need to intercept certain types of tools according to parameters, you can use the synchronous `PreToolUse` Hook, but simple command regularization is not a complete sandbox, see [Hooks](09-hooks.md).
