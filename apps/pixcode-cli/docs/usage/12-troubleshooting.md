#12 · Troubleshooting

## Collect minimal evidence first

Save `--version`, `doctor --json`, build commit or product SHA-256, full parameter array, valid working directory, exit code, signal, stdout, stderr, and masked configuration. Reproduce in an isolated environment first to avoid changing the configuration and sessions of daily development.

## Startup or configuration failed

- `Unknown option`: The parameter does not belong to this build. Confirm whether the `--model`, `--settings`, `--max-turns` and other parameters of other CLIs have been brought in; the parameters of the new source code may not have entered the old product yet.
- The model is missing or the configuration is invalid: check the personal provider file, default model selection, API type and Key; the migrated source code build will not re-read the old `model/provider` settings every time. See [Configuration](03-config.md).
- Configuration parts ignored: check JSON syntax and field diagnostics. MCP, Hook and other fields have independent verification. Do not classify all problems as credential errors.
- Build starts but resources are missing: keep bundle adjacent resources, confirm dependencies and preparation steps are complete; `doctor` will not verify all plugins, models or external programs.
- Platform or execution failure: Check CPU architecture, system version and execution permissions. Windows uses `.exe`; external Hook/MCP dependencies are installed separately.

## The tool produced no results

- `… requested permissions to use <Tool>, but you haven't granted it yet.` or `No permission client configured` (guarded mode): This call requires approval, but there is no interactive client prompt. Examine patterns, tools, and Hook decisions.
- Only output plans: Check whether the plan mode is triggered; for unattended tasks, press [Tool Configuration] (04-tools.md) to remove unnecessary plans and question tools.
- Project Hook is not executed: Check whether enabled, matcher, trust status and events occur naturally; skipped SessionStart will not be re-run after trust.
- The plug-in list is empty: check the plug-in master switch, resource preparation and diagnosis. The current version can be listed directly without requiring a model request first.
- Call failure after MCP registration: Check service authentication, protocol, external dependencies, permissions and timeout respectively; the tool name listed in the model does not constitute execution evidence.

## Output and running records

Local commands such as `/help` may return text, which cannot be used to validate the JSON structure of the normal prompt. `stream-json` should be parsed line by line and the final result line checked. Don't spell out a false success result when exiting abnormally, being canceled, or having output truncated.

Debug logs may contain task text, paths, tool output, and model requests. Default model-io logs have compression, pruning, and retention caps; missing history cannot be recovered from summaries. See [Running Records and Training Tracks](13-automation.md).

When the trace transformation occurs `model-io request.body must contain a messages array.`, check whether the original record retains `request.body.messages`. This error has been reproduced in the current default log; the file that failed to be converted cannot be used as a complete training sample, nor can it be forcibly completed with another layer of message structure. When complete data is needed, keep the actual provider request and response on the collection side.

Provide minimal reproducible tasks and evidence of desensitization when submitting an issue. Remove API keys, login tokens, cookies, and private content; retain field structures, error codes, and necessary tool results.
