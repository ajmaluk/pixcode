import {
  CoreErrorType,
  HookEventName,
  HookJSONOutputSchema,
  createCoreError,
  type ExecutionResult,
  type HookConfig,
  type HookInput,
  type HookJSONOutput,
} from "@pixcode/contracts";
import {
  createCompatibleHookStdin,
  createPluginEnvOverlay,
  expandPluginVariables,
} from "./configured-runner-input.js";
import type { ConfiguredHookRunnerOptions, HookCallback, HookCallbackResult } from "./types.js";

export function createConfiguredHookCallback(
  options: ConfiguredHookRunnerOptions,
  event: HookEventName,
  hook: HookConfig,
  matcherIndex: number,
  hookIndex: number,
  execution: { maxOutputBytes: number; timeoutMs: number },
): HookCallback {
  switch (hook.type) {
    case "command":
      return async (input, context) => {
        const stdin = await createCompatibleHookStdin(input);
        try {
          const result = await options.executionPort.run(
            {
              command: {
                mode: "shell",
                command: expandPluginVariables(
                  hook.command,
                  hook.plugin,
                  input,
                  options.getWorkingDirectory(),
                ),
                shell: hook.shell,
              },
              cwd: input.cwd || options.getWorkingDirectory(),
              env: createPluginEnvOverlay(hook.plugin, input, options.getWorkingDirectory()),
              stdin: stdin.value,
              timeoutMs: execution.timeoutMs,
              outputLimit: {
                maxBufferBytes: execution.maxOutputBytes,
                maxInlineBytes: execution.maxOutputBytes,
                persistOutput: "none",
              },
              trace: {
                traceId: input.traceId,
                sessionId: input.sessionId,
                turnId: input.turnId,
                attributes: {
                  hookEventName: event,
                  hookIndex,
                  matcherIndex,
                },
              },
            },
            { signal: context.signal },
          );
          return processHookExecutionResult(input, result, event, hook);
        } finally {
          await stdin.cleanup();
        }
      };
    case "process":
      return async (input, context) => {
        const stdin = await createCompatibleHookStdin(input);
        try {
          const result = await options.executionPort.run(
            {
              command: {
                mode: "argv",
                file: expandPluginVariables(
                  hook.command,
                  hook.plugin,
                  input,
                  options.getWorkingDirectory(),
                ),
                args: (hook.args ?? []).map((arg) =>
                  expandPluginVariables(arg, hook.plugin, input, options.getWorkingDirectory()),
                ),
              },
              cwd: input.cwd || options.getWorkingDirectory(),
              env: createPluginEnvOverlay(hook.plugin, input, options.getWorkingDirectory()),
              stdin: stdin.value,
              timeoutMs: execution.timeoutMs,
              outputLimit: {
                maxBufferBytes: execution.maxOutputBytes,
                maxInlineBytes: execution.maxOutputBytes,
                persistOutput: "none",
              },
              trace: {
                traceId: input.traceId,
                sessionId: input.sessionId,
                turnId: input.turnId,
                attributes: {
                  hookEventName: event,
                  hookIndex,
                  matcherIndex,
                },
              },
            },
            { signal: context.signal },
          );
          return processHookExecutionResult(input, result, event, hook);
        } finally {
          await stdin.cleanup();
        }
      };
  }
}

function processHookExecutionResult(
  input: HookInput,
  result: ExecutionResult,
  event: HookEventName,
  hook: HookConfig,
): HookJSONOutput | HookCallbackResult | undefined {
  if (result.status === "completed" && (result.exitCode ?? 0) === 0) {
    return attachHookDiagnostics(parseHookStdout(result.stdout.text, event), result);
  }

  if (result.exitCode === 2) {
    return attachHookDiagnostics(createExitCodeBlockOutput(input, result, hook), result);
  }

  const message =
    result.error?.message ??
    trimForPreview(result.stderr.text) ??
    `Hook process exited with status ${result.status}`;
  throw createCoreError(CoreErrorType.ToolExecutionFailed, "Hook process failed", {
    context: {
      exitCode: result.exitCode,
      hookEventName: event,
      status: result.status,
      stderrPreview: trimForPreview(result.stderr.text),
      stdoutPreview: trimForPreview(result.stdout.text),
    },
    cause: new Error(message),
    recoverable: true,
  });
}

function attachHookDiagnostics(
  output: HookJSONOutput | undefined,
  result: ExecutionResult,
): HookJSONOutput | HookCallbackResult | undefined {
  const stderrPreview = trimForPreview(result.stderr.text);
  const stdoutPreview = result.exitCode === 2 ? trimForPreview(result.stdout.text) : undefined;
  if (!stderrPreview && !stdoutPreview) return output;
  return {
    kind: "hookCallbackResult",
    ...(output ? { output } : {}),
    diagnostics: {
      ...(stderrPreview ? { errorMessage: stderrPreview, stderrPreview } : {}),
      ...(stdoutPreview ? { stdoutPreview } : {}),
    },
  };
}

function parseHookStdout(stdout: string, event: HookEventName): HookJSONOutput | undefined {
  const trimmed = stdout.trim();
  if (!trimmed || !trimmed.startsWith("{")) return undefined;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    // Non-JSON stdout is diagnostic text, and the current action cannot fail because the hook prints the log.
    return undefined;
  }

  const validation = HookJSONOutputSchema.safeParse(parsed);
  if (!validation.success) {
    throw createCoreError(
      CoreErrorType.ToolExecutionFailed,
      "Hook stdout failed HookJSONOutput schema validation",
      {
        context: {
          errors: validation.error.issues.slice(0, 20),
          hookEventName: event,
        },
        recoverable: true,
      },
    );
  }

  return validation.data as HookJSONOutput;
}

function createExitCodeBlockOutput(
  input: HookInput,
  result: ExecutionResult,
  hook: HookConfig,
): HookJSONOutput {
  const reason =
    trimForPreview(result.stderr.text) ??
    trimForPreview(result.stdout.text) ??
    "Hook blocked execution";

  if (input.hookEventName === HookEventName.PreToolUse) {
    return {
      continue: false,
      reason,
      hookSpecificOutput: {
        hookEventName: HookEventName.PreToolUse,
        permissionDecision: "deny",
        permissionDecisionReason: formatPreToolUseExitCodeReason(input.toolName, result, hook),
      },
    };
  }

  if (input.hookEventName === HookEventName.PermissionRequest) {
    return {
      continue: false,
      reason,
      hookSpecificOutput: {
        hookEventName: HookEventName.PermissionRequest,
        decision: {
          behavior: "deny",
          message: reason,
        },
      },
    };
  }

  if (input.hookEventName === HookEventName.Stop) {
    return {
      decision: "block",
      reason,
    };
  }

  return {
    continue: false,
    reason,
  };
}

/** Placeholder when stderr is empty; stdout is no longer used when exiting code 2. */
const NO_STDERR_OUTPUT = "No stderr output";
/** Reject placeholders for Hook commands in text: the commands may contain credentials and will not be sent to the model. */
const HIDDEN_COMMAND = "command hidden";
/** Source line appended by plugin Hook after reject text. */
const PLUGIN_SOURCE_LINE = (pluginName: string): string =>
  `\nThis hook comes from the ${pluginName} plugin.`;

/**
 * Exit code 2 Text seen by the model when rejecting the tool (docs/hooks-runtime-contract.md "Text seen by the model when rejecting PreToolUse").
 * Reason for repair: Originally only stderr was previewed (stdout was used when it was empty), and the model would regard the diagnostic output of stdout as a rejection reason; now when stderr is empty
 * Write No stderr output, and write out the source plugin. The blockReason of Hooks details still uses the old preview.
 * Reason for repair: The Hook command may contain credentials, and this text will enter tool_result, session persistence and subsequent provider requests, so it is fixed to write
 * placeholder words. The desensitized command cannot be changed back: desensitization is a blacklist and cannot cover writing methods such as `curl -u user:pass`.
 */
function formatPreToolUseExitCodeReason(
  toolName: string,
  result: ExecutionResult,
  hook: HookConfig,
): string {
  const stderr = trimForPreview(result.stderr.text) ?? NO_STDERR_OUTPUT;
  const pluginLine = hook.plugin ? PLUGIN_SOURCE_LINE(hook.plugin.name) : "";
  return `PreToolUse:${toolName} hook error: [${HIDDEN_COMMAND}]: ${stderr}${pluginLine}`;
}

function trimForPreview(value: string, maxLength = 4000): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, maxLength)}...`;
}
