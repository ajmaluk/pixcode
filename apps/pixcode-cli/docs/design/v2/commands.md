# Command Center

## CLI Process Identity

CLI command names continue to be `pixcode` for compatibility with existing npm `bin`, scripts, help and documentation examples. The process names of ordinary CLI and Agent remain `pixcode-cli`; the MCP plug-in process started through `__pixcode-plugin-host` uses `pixcode-mcp-<plugin-name>` to avoid mistaking the plug-in host for the Agent in the process viewing tool.

The entry layer first selects the role according to the startup subcommand, and then sets `process.title` before loading the bootstrap, TUI, provider, storage or plug-in module. The plug-in name is taken from the `@` part in front of the existing `PIXCODE_PLUGIN_ID`, and the leading and trailing spaces are removed and converted to lowercase; the name must conform to `[a-z0-9][a-z0-9._-]{0,127}`. Use `pixcode-mcp` when missing or invalid, without guessing the name from the file path. This value is only used for display and does not participate in permission or plug-in identity determination. Normal commands remain `pixcode-cli` even with the plugin ID environment variable.

This behavior does not add new environment variables and does not depend on platform shell or binary file name; ordinary Node bundle, `tsx` development portal and SEA binary share the portal naming logic. Storage migrations with `--prepare-storage` remain unchanged to avoid affecting the Host Worker hosting them. Display and truncation of names by operating system tools remains platform-limited.

`pixcode doctor --json` must report both `cli.processName` and `runtime.processTitle`, and normal `pixcode doctor` output should also show the current process name, making it easier for scripts and human diagnostics to verify that the actual running process has applied the contract.

PixCode's slash command entry is on the CLI/bootstrap side, not the TUI side. TUI simply passes user input to a `submitPrompt` function and renders progress based on runtime events.

For a list of TUI slash command candidates, see [`tui-slash-command-suggestions.md`](./tui-slash-command-suggestions.md). The candidate list only consumes the read-only command surface exposed by command center and does not have command execution logic.

Currently registered built-in commands:

- `/btw <question>`: Answer a short side question in a bypass; does not create a normal turn, does not write the question or answer to the main session context, and does not interrupt the running main turn. See [`btw-side-question.md`](./btw-side-question.md) for details.
- `/compact [instructions]`: Take the existing core manual compact path, allowing additional summary instructions.
- `/expert [status|resume|stop|<task>]`: Start or manage expert workflow; when adding tasks, the current session is switched to `yolo` by default, and multiple agent activities are scheduled through the workflow runtime.
- `/effort [list|<level>]`: Query or switch the reasoning/thinking depth of the current session; the optional level comes from the reasoning metadata of the current model catalog/config. The interactive TUI is selected within composer using a candidate popup like `/model`, submitting an explicit `/effort <level>`. `/variant` is an input compatible alias.
- `/fork [latest|checkpointId]`: Fork a new session from the workspace checkpoint; without parameters or `latest` uses the latest checkpoint, if there are parameters, fork by checkpoint id.
- `/help [command]`: Local read-only display of slash command help; no session is created, no model request is sent, and no external I/O is accessed. When there are parameters, only the usage of the target command is displayed. The parameters can be with or without the leading `/`.
- `/login`: Use PixCode/Z.AI CLI OAuth device flow to log in; the command layer calls the bootstrap login service and does not create a normal model session. After Init returns the authorized URL, the link must be displayed immediately through the assistant transcript message to avoid SSH/remote terminal scenarios where only the browser is opened on the host and the user cannot see the copyable link.
- `/locale [auto|en-US|zh-CN]`: Query or switch the current UI language, and persist the request value to the configuration file; `/language` is an input compatible alias.
- `/logout`: Clean up the PixCode login state in the shared credential store; do not create a normal model session.
- `/mcp [list|status|connect <server>|disconnect <server>]`: Query or manage the MCP server connection status visible in the current session; the command layer only calls the MCP management interface exposed by app/server.
- `/mode [plan|build|edit|yolo]`: Query or switch the permission mode of the current TUI session; when the interactive composer enters `/mode`, a local popup with the same shape as `/model` is opened, and the selection is submitted with explicit `/mode <mode>`; `edit` automatically accepts file editing tools such as `Write`, `Edit`, `ApplyPatch`, and other high-risk or non-editing operations still press build Policy confirmation; `auto` can be displayed but entry from TUI is not allowed yet.
- `/model [list|main|lite|provider/model]`: Query or switch the main model of the current session; optional models come from `model.main`, `model.lite` and all configured `provider.*.models`. The state is saved by app/server. TUI does not hold the model state.
- `/new`: Start a new root session and switch the current TUI subsequent prompt to this session. This command does not send model requests, restore recent sessions, or copy old session transcripts or checkpoints; session runtime configurations such as permission mode/model are reinitialized according to the current CLI/TUI configuration. Errors bubble up when creation fails and are displayed by the TUI as normal commands fail. `/clear` is its alias and must behave exactly the same.
- `/resume [sessionId]`: Resumes the specified session when there are parameters; restores the most recently active root session in the current directory when there are no parameters. The `sessionId` here is the PixCode session id, usually in the form of `sess_...`, corresponding to the `sessionId` field in the CLI JSON output, not `traceId`, `turnId`, `messageId` or `toolCallId`. `/continue` is an alias for `/resume`.
- `/rewind [latest|checkpointId]`: Take the core checkpoint/rewind path to view the latest checkpoint or restore the workspace file according to the target checkpoint.
- `/update [check|install|help]`: Check for or install the latest installed PixCode CLI distribution release. Defaults to install when the running release is behind; `check` reports versions without changing files. Only an installer-managed release (`<install-root>/releases/<version>` with `current`) can self-update; source checkouts, Desktop-bundled Agents, Web/mobile, and Source Server installations return an explanatory response and keep their existing update owner. See [`specs/cli-update-command.md`](../../../../../specs/cli-update-command.md).
- `/skill`: Read-only list of skills discoverable in the current working directory. No session is created, no model request is sent, and the `Skill` tool is not called.
- `/skill <name> [task]`: Force the next prompt to load the specified skill before continuing to execute the task.
- `/workflow [what the workflow should accomplish]`: built-in prompt command, the same as `/init`: TUI/headless only recognizes the name and hands the original text to `submitPrompt`, bootstrap's builtin prompt resolver expands into "First use the `Skill` tool to load the built-in `dynamic-workflows` skill, and then write the script to call `CreateWorkflow`" prompt word (`$ARGUMENTS` replacement). The command text and skills are built-in with the CLI and do not depend on any plug-ins; the App protocol side is subject to the dynamic workflow gray gate (`docs/dynamic-workflow/launch.md` "Gray release"); TUI/headless is subject to the process parameter `--workflow-mode`. When the default is `disabled`, the `/` panel and `/help` do not list the command, and the TUI hand type will prompt the local prompt and do not send the model, headless Exit with error 1. `workflow` is a reserved name, and custom commands with the same name will not be broadcast or expanded.
- `/dwf [list|cancel [runId]|resume <runId>]`: List, cancel or resume the dynamic workflow run of this session (`docs/dynamic-workflow/launch.md` "`/dwf`"). As usual, `list`/`cancel` under `--workflow-mode disabled`, `resume` will reject with the same disabled sentence before requesting the server.
- `/goal [pause|resume|clear|replace <objective>|<objective>]`: Query or manage the current session goal; after setting or restoring the active goal, the runtime will continue to advance the goal when it is idle and not in plan mode. `/target` is alias compatible and is only used to receive old client and old script input; help, suggestions and new documentation must display `/goal`.

All `/goal` write operations must first go through the goal/target compatible interface exposed by bootstrap/app, and then the runtime writes out the compatible `target_changed` session event. TUI, PixCode app-server and future replay/debug project consumption events, and do not parse the command and return the text to determine the goal status.

Process-level CLI commands:

- Global `--cwd <path>`: Specify the effective working directory of this CLI command. This directory will serve as the session `workingDirectory`, dotenv search starting point, skill discovery directory, `--continue`/`/resume` recent session query directory and `doctor` report directory. Relative paths must resolve to absolute paths based on the current directory when the CLI is launched; empty, non-existent, inaccessible, or non-directory paths must return an explicit error at the CLI entry boundary, and app/session must not be created and model requests must not be sent. Implementations must not call `process.chdir()` to avoid polluting the Node.js process where TUI, PixCode app-server, multi-session and background tasks reside. `--cwd` is a CLI parameter override and does not add `PIXCODE_*` environment variables. If you want to add the environment variable form later, you must first add the purpose, priority, error behavior and test coverage.
- Global `--prompt <text>`: Acts as a script-friendly one-round headless entry. When `--mode` is not explicitly passed in, the CLI must create the runtime in `yolo` permission mode to avoid the headless prompt of the non-interactive broker from stopping in the approval flow on the common path of writing files and executing commands; explicit `--mode build|edit|plan|yolo` still takes precedence over this default value. This default only belongs to the `--prompt` entry and does not change the initialization mode of parameterless TUI, `pixcode tui`, PixCode app-server session or individual `--target`.
- Global `--browser-use=headless`: Explicitly enable CLI managed CDP Browser Use for `--prompt`, `--target` and TUI. The CLI starts native headless Chromium on the first backend discovery and only returns the `type: "cdp"` descriptor after completing the CDP handshake. This parameter does not use `agent-browser` and does not change the browser-use plugin/node_repl model entry; Chromium must not be started when the plugin is disabled. `pixcode app-server` must fail closed when using this parameter to avoid the Desktop/Web Remote shared-host link from obtaining a second browser runtime.
- Global `--browser-executable <absolute-path>`: Specify the Chrome/Chromium executable used by `--browser-use=headless`; cannot be used alone. When omitted, only the browser and Playwright cache installed on this machine will be searched, and P0 will not be downloaded from the Internet. Path or executability errors must occur before app/session is created; implementation uses cross-platform path/fs API and parameter array spawn, without shell, does not add `--no-sandbox` by default.
- Global `--browser-state <path>` / `--no-browser-state`: Inject read-only Playwright storage state login state for `--browser-use=headless`. Automatically load `~/.pixcode/cli/browser-state.json` when no parameters are passed (when it exists); `--no-browser-state` turns off default loading; both are mutually exclusive, and neither can be used without `--browser-use=headless`. Missing files or verification failures must occur before app/session is created. The file is re-read when the BrowserContext is created for each session, and login changes in the session are not written back. The full contract is available at `docs/browser-use/2026-11-17-cli-browser-state-spec.md`.
- Global `--workflow-mode <disabled|onDemand|alwaysOn>`: Determines the dynamic workflow surface of this process's TUI and headless (`--prompt`, `--target`) sessions. The semantics are the same as the server-side `dynamicWorkflow.mode` (`docs/dynamic-workflow/launch.md` "The standalone CLI: `--workflow-mode`"). **Default is `disabled`**. Use shared `normalizeDynamicWorkflowMode` for the value (accurate spelling, ignore leading and trailing blanks). Illegal values ​​will report an error at the CLI entry and list three values. The exit code is 1 and app/session will not be created. The mode of `app-server`/`agent-server` is determined by the Host. If this parameter is used, a scope error will be reported. Subcommands such as `login`, `plugins`, `skills`, and `doctor` that do not create a session will also report errors. The entrance folds mode into two explicit runtime fields at once, `dynamicWorkflowEnabled = mode !== "disabled"`, `dynamicWorkflowToolsOnDemand = mode === "onDemand"`, and writes them into every app created by this process (including `/new`, `/resume`, and fork); mode is not dropped to disk, and resume switches silently to different modes. No new environment variables or configuration keys are added.
- Global `--target <objective>`: used for compatibility with headless goal scenarios, which is equivalent to executing `/goal <objective>` in a headless session; the CLI must reuse the goal semantics of the command center instead of reinventing a target-only control flow. `--resume` / `--continue` will act on the restored session; if not specified, it will act on the new session. `--target` is not combined with `--prompt`; use `--prompt "/goal ..."` when explicit slash command form is required. Implementations MUST NOT transform `--target` into an environment variable.
- Global `--target-replace`: Explicit override confirmation switch for `--target`. If the current session already has a goal and `--target-replace` is not explicitly provided, the CLI must return an explicit error locally, must not silently overwrite the goal, and must not send a model request. `--target-replace` must report an error when appearing alone.
- `pixcode skills list`: Read-only list of skills discoverable in the current working directory. It reuses bootstrap's skill discovery interface and does not start TUI, create a session, or send model requests; `pixcode skills` is equivalent to `pixcode skills list`. Normal output displays name, scope/source, description and path; `--json` outputs structured skills and diagnostics; `--verbose` appends diagnostics after normal output.
- `pixcode commands list`: Read-only list of custom prompt commands discoverable in the current working directory. It reuses bootstrap's custom command discovery interface and does not start TUI, create a session, or send model requests; `pixcode commands` is equivalent to `pixcode commands list`. Normal output displays `/name`, argument hint, scope/source, description and path; `--json` outputs structured commands and diagnostics; `--verbose` appends diagnostics.
- `pixcode login`: Use PixCode/Z.AI CLI OAuth device flow to log in. After browser authorization, write the sensitive token into `~/.pixcode/v2/credentials.json` shared with desktop PixCode, and only patch the non-sensitive provider/model default configuration in `~/.pixcode/cli/config.json`. `--no-browser` only prints the authorized URL, does not automatically open the browser, and continues to poll.
- `pixcode logout`: Clear the PixCode login state in the shared credential store; if `oauth:active_provider` is currently `zai`, clear the active provider synchronously.
- `pixcode update [check|install] [--check] [--json]`: Process-level form of `/update`; checks or installs the latest installed CLI distribution release. It is not the Source Server updater, which keeps its own `pixcode update` against `~/.pixcode/server`.
- `pixcode doctor`: Outputs runtime and packaging hypothesis checks, and is the only process-level entry point to CLI health checks and smoke-test.

`pixcode hello` is no longer a supported command. The CLI does not preserve greeting/smoke-test commands without business semantics; scripts, documentation, and tests need to use `pixcode doctor` or `pixcode --version` to express health checking intent.

PixCode protocol client carries session/config operations through the protocol's native capabilities, so it only broadcasts read-only help and prompt commands:

- `help`: Corresponds to `/help [command]`, and bootstrap directly returns the current PixCode app-server command surface without creating a model turn.
- `compact`: corresponds to `/compact [instructions]`.
- `workflow`: corresponds to `/workflow [what the workflow should accomplish]`, `source: "builtin"`, broadcast immediately after `goal`; when the grayscale door is closed, the entire line will not be broadcast, and `/workflow` will not be expanded by hand.
- `goal`: Corresponds to `/goal [pause|resume|clear|replace <objective>|<objective>]`, which is read and written locally by bootstrap session goal; when there is a target, `/goal <objective>` and `/goal replace <objective>` are processed as replacements, and continue to be compatible with `target_changed` / `_meta.pixcode.target` projection status; `/target` Only used as an input compatible alias, not broadcast to new clients.
- `skill`: corresponds to `/skill <name> [task]`, which is rewritten from bootstrap to explicit `Skill` tool calling requirements; PixCode app-server side skill discovery is still carried by the protocol's native skill UI, and does not interpret `/skill` bare commands into a list.

The "plan mode" of the app is Composer's local list operation, and the reuse standard Plan switch is selected; the protocol directory is no longer broadcast
`/plan [task]`, CLI does not provide corresponding prompt expansion. `plan` keeps the name reserved to prevent custom commands from taking over the entry.
For specific interactions with the App, see [Plan Mode Quick Entry](../../../../../docs/plan-slash-command.md).

PixCode app-server `/help` only displays commands already broadcast by PixCode app-server, and must not mix in local-only commands like `/mode`, `/model`, `/resume`, `/mcp`, avoiding clients seeing unexecutable local TUI operations.

`/btw` Do not enter PixCode app-server `available_commands_update` yet. After the PixCode app-server client requires the side-result UI, it should request the side-result through the `pixcode.dev/session/sideQuestion` extension method instead of broadcasting `/btw` as a normal prompt command or injecting it into the main session.

The command broadcast of PixCode app-server uses `available_commands_update` session update; do not stuff these commands into the `initialize` or `session/new` response body, and do not let the transport layer understand the semantics of PixCode command.

Command recognition, parameter parsing and session switching are in the command layer, and the UI is only responsible for triggering and displaying results. If you want to add a command palette, custom command or MCP prompt command in the future, continue to expand the command center and do not insert specific command branches into the TUI.

Successfully processed slash commands should log the original command text via the input-history port best-effort for use by TUI `Up` history recall; for example, a `/help` recall should restore `/help`, rather than losing the local command or restoring the expanded prompt. History writing failures must not affect command responses. `/login` forms that contain sensitive parameters such as API keys must not be written to history.

For the design of custom prompt command, see [`custom-commands.md`](./custom-commands.md). This capability is planned as a dynamic command source for the command center: markdown files only define reusable prompt templates, which are discovered and read through the adapter. The TUI/PixCode app-server only consumes the read-only command surface, and the final execution still enters the ordinary runtime turn. The P0 target is compatible with the common `.claude/commands/*.md` file form, while giving priority to PixCode's native `.pixcode/commands` and `.agents/commands`, and incorporating high-risk capabilities such as `allowed-tools`, `model`, and dynamic shell/file expansion into permissions and I/O boundaries.

`/help` Test coverage:

- slash command parser recognizes `/help` and `/help model` as known commands.
- When command center executes `/help`, the app will not be created, the model prompt will not be sent, and the current command surface will be returned.
- command center logs `/help` as `slash_command` when history source is available, but does not log API-key login commands.
- Non-interactive `pixcode --prompt /help` directly outputs the same command surface without creating a runtime.

CLI process identity test coverage:

- The process name constant set in the entry layer is `pixcode-cli`, and the ordinary command name is still `pixcode`.
- `pixcode doctor --json` outputs `cli.processName = "pixcode-cli"` and `runtime.processTitle = "pixcode-cli"`.
- Normal `pixcode doctor` output contains the current process name to facilitate manual diagnosis.
- The real plug-in sub-process has displayed `pixcode-mcp-<plugin-name>` when the module is imported; both Node and desktop bundle verify this behavior, while retaining the constraint that the plug-in entry does not evaluate the Agent module.
- `pixcode-mcp` is displayed when the plugin ID is missing or invalid; ordinary commands are not affected by the plugin ID environment variable.

Headless `--prompt` test coverage:

- When `--prompt` is not passed `--mode`, the permission mode passed to runtime is `yolo`.
- `--prompt --mode build|edit|plan|yolo` preserves explicit overrides and is not overridden by headless defaults.

CLI Browser Use test coverage:

- `--browser-use` only accepts `headless`; `--browser-executable` fails before app creation when used alone or when the path is invalid.
- prompt/TUI injects the same managed CDP runtime into the current app; session replacement closes the old context without leaking tabs.
- When browser-use plugin is disabled, the universal node_repl is still available, but Chromium is not started and the browser broker is not injected.
- app-server rejects headless parameter and does not change Desktop/Web Remote shared-host ownership.
- Source resolution, mutual exclusion, default file discovery, pre-start failure and per-session injection of `--browser-state` / `--no-browser-state`. For acceptance use cases, see `docs/browser-use/2026-11-17-cli-browser-state-spec.md` §9.
- Real Chromium E2E without `DISPLAY` for Linux must go through MCP node_repl, plugin browser-client, broker and port,
  You cannot use a mock that directly calls the adapter to pretend to be a Browser Use full link.

`--workflow-mode` test coverage (launch.md DWG-14 ~ DWG-17):

- TUI and `--prompt` write `dynamicWorkflowEnabled: false` by default; `onDemand` / `alwaysOn` write corresponding two booleans; TUI's `/new` and `/resume` use the same pair; illegal values ​​exit 1 and do not build the app.
- `app-server`, `agent-server`, `login`, `skills` exit 1 with this parameter; `--prompt`, `--target`, `tui` accept.
- TUI's `/` suggestions and `/help` under `disabled` do not contain `workflow`; `/workflow` gives local prompts and does not adjust `submitPrompt`; `/dwf list`/`cancel` works as usual, `/dwf resume` does not adjust `resumeWorkflowRun`.
- `disabled` Down headless `-p "/workflow ..."` Exit with error 1, do not build app;`--workflow-mode alwaysOn` Always walking normally prompt path.

Headless `--target` test coverage:

- `--target` When used alone headless `/goal ...` Semantics; with `--prompt` appear at the same time CLI Entry boundary error.
- `--target-replace` allows overwriting existing goals; `--target-replace` will report an error if it appears alone.
- `--prompt "/goal ..."` and separate `--target ...` will go through the same command center goal semantics; `--prompt "/target ..."` will remain compatible for the time being; headless must return an explicit error when it cannot interactively confirm the replacement, and the selection must not be discarded silently.

## TUI `/model` persistence

`/model <target>` When the main model is successfully switched, the app/server must synchronously update the model ref of the current runtime and the `model` main model selection in the configuration file to prevent the model seen in the TUI from only staying in the memory state. TUI still only calls command center and does not directly read or write configuration files.

In the interactive TUI, when composer enters `/model` or `/model`, a command-shaped model popup is opened above the input box; the popup window is filtered by model id, alias, name and the generated `/model <provider/model>` command text. The model name is displayed first on the left side of the row layout, and the weakened provider name is displayed right-aligned on the right side. Up/Down moves the highlight, Enter submits the switch through explicit `/model <provider/model>`, and Tab only completes the highlighted model into the input box. Commit empty `/model` and `/model list` to retain plain text lists for replication, troubleshooting, and non-popup clients.

The persistence target is selected based on the loaded configuration source: the project config containing the model configuration is updated first, and the user config containing the model configuration is updated second. Environment variables, CLI override and session injection are only used as runtime overrides and are not used as placement targets for `/model`. When there is no writable configuration source or writing fails, `/model` returns failure and leaves the current runtime model unchanged.

Configuration writing only patches the main model selection: `model: "provider/model"` in string form continues to maintain string form; `model.main` in object form is replaced, and other fields such as `model.lite`, `provider`, `mcp`, `skills`, `permission` must be retained. The config adapter is responsible for atomic write and cross-platform path processing. Logs must not output sensitive fields such as API keys and headers.

Test coverage:

- The config adapter can patch the main model in both string and object model shapes and retain other fields.
- bootstrap `setModel()` only updates the runtime model after successfully writing the configuration.
- TUI `/model` wiring continues to only go through app/server `setModel()` and does not add business status at the TUI layer.

## TUI `/effort` Deep thinking

`/effort` is a local command-center command and does not send model requests. It only acts on the main model reasoning/thinking provider options of the current session, and writes the successfully selected level into `local_setting(model.reasoningLevel)` as a global preference for subsequent new sessions to reuse when the current model supports this level. `/variant` is the exact equivalent input alias; help and new documentation show `/effort` as the main command.

The optional level must come from the current model's catalog/config reasoning metadata. When there is no reasoning metadata, reasoning disabled, or level is empty, the command returns a local prompt of "The current model does not support effort selection" and does not create a normal turn. Returns the currently available list when the user enters an unsupported level, leaving runtime provider options unchanged.

In the interactive TUI, when `/effort`, `/effort`, `/variant` or `/variant` is entered, composer uses the local candidate popup with the same form as `/model` to display and filter the optional levels; Tab will complete the current candidate into explicit `/effort <level>`, and Enter will also be resolved into explicit `/effort <level>` when submitted. TUI only consumes the optional level list exposed by app/server, does not directly parse reasoning metadata, and does not save business status. When submitting an empty `/effort`, `/variant`, `/effort list` or `/variant list`, command center returns a plain text list for replication, troubleshooting and non-popup clients.

When the switch is successful, the app/server must update the runtime `modelProviderOptions` synchronously and return the new `thoughtLevel` projection to the TUI/PixCode app-server. A structured warning is logged when writing global preferences fails, but the runtime state of the current session that has been switched remains successful, preventing local preference storage failures from blocking users from continuing to work.

Test coverage:

- slash command parser recognizes `/effort` and `/variant` as the same command and preserves `rawName`.
- TUI composer opens local candidate popup when typing `/effort` or `/variant`, Tab/Enter selects candidate and commits explicit `/effort <level>`.
- Command center returns a plain text list when executing empty `/effort` or `/effort list`; when executing `/effort <level>`, it only calls app/server `setThoughtLevel()` and does not send the model prompt.
- bootstrap `setThoughtLevel()` updates runtime provider options, returns `thoughtLevel`, and does its best to write global reasoning level preferences.
- Subsequent new sessions will read the global reasoning level without explicit runtime provider options; if the current model does not support this level, it will fall back to the model's default reasoning level.

## TUI `/locale` persistence

`/locale` is a local command-center command and does not send model requests. When there are no parameters, the current effective locale and configurable values ​​are displayed; when `auto`, `en-US` or `zh-CN` is used, the `setLocale()` exposed by app/server is called, and the new effective locale is returned to the TUI after success. TUI only consumes the `locale` projection in the returned result and reselects the copy catalog. It does not directly read or write the configuration file, nor does it save the business status.

The persistence target is selected according to the configuration ownership of the UI language: if the current project config explicitly contains `ui.locale`, update the project config; otherwise update the user config, and create `~/.pixcode/cli/config.json` if it is missing. CLI `--locale` is overwritten by the current process, but `/locale` in TUI can overwrite the locale used when creating apps in subsequent `/new` and `/resume` in the current process.

Only patch `ui.locale` is written, other fields such as `model`, `provider`, `mcp`, `skills`, `permission` must be retained. `auto` is placed according to the requested value, and the effective locale of the current process continues to be parsed according to the adapter detection result; when no supported language is detected, it is `en-US`. Returns an explicit error when writing fails, leaving the current effective locale unchanged.

Test coverage:

- slash command parser recognizes `/locale` and `/language` as the same command.
- command center does not create model turn when executing `/locale` query.
- When command center executes `/locale zh-CN`, it calls app/server `setLocale()` and returns the `locale` projection for TUI to switch copy catalog.
- The config adapter can patch or create `ui.locale` and preserve other configuration fields.
- bootstrap `setLocale()` only updates the effective locale after the configuration is written successfully.
- CLI TUI wiring after `/locale` allows subsequent `/new` apps to use the new locale override.

## TUI `/new` behavior

`/new` is the session switching command within TUI, and `/clear` is the fully equivalent alias. Command center uses the `newApp` factory provided by bootstrap/CLI to create a new app/runtime without `sessionId` and without `resume` tag, and set it as the current active app. The new app will immediately obtain a new session ID; the current persistence implementation still writes to the session store on the first turn of the session according to runtime rules. TUI continues to only call `submitPrompt`, without directly accessing the session store, nor saving the business session state.

The response returned to the TUI must contain the new session id for the user to copy to `--resume` or `/resume <sessionId>` after the first turn persists. The response should also ask the TUI to reset the current session projection to avoid new session panels continuing to display the old todo, token, or background terminal state. When TUI receives a session reset result that does not carry `restoredMessages`, it must clear the current transcript and then append a local command to confirm; such reset results as `/resume` that carry `restoredMessages` will replace the current display with the restored transcript. If the current client does not provide `newApp`, a clear unavailability prompt will be returned; if the creation of the app fails, the original error chain will be retained and the existing errors of TUI will be displayed and processed.

Test coverage:

- slash command parser recognizes `/new` as a known command.
- slash command parser recognizes `/clear` as an alias for `/new` and retains the original `rawName` for help and audit display.
- When command center executes `/new`, it does not call the model prompt, does not call `/resume`’s recent session parsing, and returns the new session id.
- When command center executes `/clear`, it reuses the same path of `/new` and returns the same session reset/session id result.
- CLI TUI wiring sends subsequent prompts to the newly created active app after `/new`.
- TUI transcript merges and clears old messages when session reset and there is no `restoredMessages` to prevent new sessions from continuing to occupy the old session display space.

## Auth Login Setup

`/login`, `/logout` and process-level `pixcode login` / `pixcode logout` share the bootstrap service of [`auth-login.md`](./auth-login.md). OAuth, opening the browser, credential reading and writing, and configuration patches are all placed in the adapter/bootstrap layer; core does not read environment variables, make direct network requests, or directly write configuration files.

When saving the token, reuse the desktop PixCode's `~/.pixcode/v2/credentials.json` encrypted key-value store. `~/.pixcode/cli/config.json` only patches non-sensitive fields related to provider/model, retaining existing `mcp`, `skills`, `permission` and other configurations; the new configuration uses provider-first shape and does not restore bak's flat `provider/model/baseURL/apiKey` configuration.

Test coverage:

- slash command parser recognizes `/login`, `/logout` as known commands.
- When command center executes `/login` and `/logout`, the app will not be created and the model prompt will not be sent.
- Process-level `pixcode login` can output the authorization URL and successful login user through the injected bootstrap login service.
- Process-level `pixcode logout` can output cleaning results through the injected bootstrap logout service.
