# 04 · Tools and Evaluation Configuration

The tool set is determined by a combination of build, model capabilities, run configuration, plugins, MCP and hosting. Don't write down the number of tools for a run as a fixed product contract, and don't treat the tool names listed by the model as a registry.

## Confirm whether the tool is available

Common capabilities include file reading and editing, command execution, web page access, skills, subtasks, and session control. The actual name is based on the request and run events sent to the provider. When strict comparison of tool surfaces is required, record the `tools` field of the request on the controlled test provider and save the tool schema; production requests may contain information related to task content and credentials, and sensitive data must be processed before archiving.

There are three conditions for tool appearance, permission permission and successful execution:

```text
Configuration and registration filtering → Tool declaration in model request → Model initiated call
→ Parameter verification, permissions and Hooks → Actual execution → Tool results → Model reply
```

Inline search branches can hide standalone Glob/Grep tools when available in Bash. The search tool surface may change after disabling Bash; disabling a tool does not necessarily mean that a capability is completely lost.

## Non-interactive task template

```sh
pixcode --prompt "Task Description" --cwd /absolute/path/to/task --mode yolo --disallowed-tools "AskUserQuestion EnterPlanMode ExitPlanMode" --json --no-color
```

Normal `--prompt` has no interactive approval client. Tools that require questions or approval may fail. For tasks that do not require human intervention, removing the above tools can avoid entering the planning or questioning process; this will change the experimental conditions and should be recorded in the evaluation configuration. `yolo` also does not guarantee that all tools that declare forced confirmation will work.

Determines whether to disable subtasks, memories, skills, MCPs, plugins, and workflows by task protocol. Disabling subtasks also closes `features.subagent` and removes `Agent Task`. The current source code is available with `--workflow-mode disabled`; old builds should first detect parameter support and do not add it unconditionally.

`--disallowed-tools` removes complete tools from the tool registration layer, suitable for fixed experimental tool surfaces. `permission.disallowedTools` in the configuration is a permission determination and should not be regarded as its equivalent replacement; in particular, it cannot be assumed that all permission configurations constrain `yolo`.

Removing WebSearch/WebFetch cannot disconnect the network: Bash, MCP, plug-ins or browsers may also access the network. Network, file system, process, and resource limits should be enforced by the task container or the operating system.

## Minimum acceptance

Execute a specified file writing task and a command task in the one-time workspace. The actual contents of the file, tool results, and process status are checked, and a separate script determines success. Run the denial scenario again to confirm that the restriction is indeed in effect. Review scores cannot rely on the last sentence of the model, "Completed."

Training data should retain actual tool calls and results, including rejections, timeouts, and failures; do not make up the model's representation of the tool as a successful call. For output and trajectory description, see [Batch Task](13-automation.md).
