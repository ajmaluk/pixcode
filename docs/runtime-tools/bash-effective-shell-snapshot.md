# Bash Effective Shell Snapshot

## Background

The shell selection of Bashir tool will affect three types of behavior:

- The Bash command is actually executed by which shell.
- provider-visible It's... `# Environment` It shows which Shell.
- Explore sub-task inherited from the performance environment and the prompt environment.

In the past, this information was derived from environmental variables, implementation of adapter, settings/runtime Reads in config and is prone to inconsistencies between "shells seen by models" and "shells actually executed by Bash". This document defines a unified running-time contract.

## Core compacts

Run-time maintenance of a runtime level `ExecutionShellSelection`(`config.bashShellSelection` It's a valid shell. Selfaction does not drop the library: the new session and the cold result both read the user 's current shell settings and, like other environment fields, changes inform the model through environment bulletins.

- Normal session creation and default preheaters do not resolve the user configuration shell selection.
- `apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts` It's the only homeer for session shell envInfo watch before initialisation, reading and initial distribution.
- Unify users to execute border passage before new session first accepts input `session/requestRuntimePreferences` It's... `user-execution` scope read the current shell candidate one time to the host of which you belong, and then by `initializeSessionShellEnvironmentIfNeeded()` Initialization. The request is pending for a maximum of 15 seconds; Overtime by protocol bugs the first user to perform without retrying or retreating silently to another shell.
- The cold resume is the same as the new session: the resume entry uses the same reading to initialize action before restoring history, and does not use the shell when the session is created.
- Bash tool execution, `# Environment` It's an announcement. `Shell` Fields `display.name`), Explore sub-tasks use the same self-action in the environment and child runtime.
- Runtime does not hot update during survival: users switch shell settings within the same runtime, and the current session continues with initialised self-action; New session immediately uses a new value, and there is already a new value for a new session at the next card result.
- This is just a hidden preheat of a new session, not a stable session that the user has already started. The preheat creates without reading the user profile shell selection.
- legacy `session/send`, V4 `sendText`, create/resume/subscribe No shell candidate; Host reading only occurs Agent Unanimous user executes borders and resume entrances, cannot allow desktop/mobile Or separate branches are maintained for each command entrance.
- App layers share the same user-executed border with the normal prompt, Goal external activity, extert workforce and script workworkforce. Any entry that will start a model turn or workwork child entry must first call this boundary to initialize shell and then start turn or create a subruntime.
- Protocol `session/create` / `session/resume` No shell candidate is accepted, avoiding the caller mistakenly believing that the session shell can be overridden at the creation or restoration stage.
- Old version written `runtime/bash_shell_selection` The session is not read, nor is it migrated.

## Bash Runtime `.sh` Snapshots

Bash tool runs with three similar names but different duties:

1. session shell selection
   - By `apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts` Management.
   - Determines the effective shell of the current runtime provider-visible `# Environment` Shell fields, shell plays inherited from Excellore.
   - Runtime will not be hotly updated during survival due to settings switching; It's not. `.sh` It doesn't leave a library.

2. shell init snapshot
   - By `apps/pixcode-cli/packages/adapters/src/exec/shell-init-snapshot.ts` Management.
   - POSIX/Git Under Bash, daapter executes snapshot creation script, source user rc files for the first time using login shell and puts functs, liases, shell options, PATH Writing PixCode Under Storage `shell-snapshots/snapshot-${shell}-${timestamp}-${random}.sh`.
   - functions/options/aliases Export policy: Export only when the user rc exists, filter the list under underlined to complete the function, options/aliases Output maximum 1000 rows in Git Bash/MSYS/Cygwin Filter Down `winpty` aliases.
   - Snapshot creation profile writing with postter side host path; Git Bash path conversion only occurs when following a real command source snapshot.
   - After the creation succeeded, the rash tool command will first source this snapshot, then execute the real command with a non-login shell, i.e. spawnargs from `-c -l <command>` Turn into `-c <command>`.
   - Reduce to original behaviour when creating failed, continue using `-c -l <command>`.
   - Hot resume if it's still the same adapter/manager, you can continue to reuse the current process.
   - Cold resume does not restore snapshot files path; After initializing the current shell action, the first Bash toolcall recreates shell init snapshot.
   - Old snapshot will not be scanned/restored, nor will it be pressed. session/hash (a) Reuse the same name file; The new process will create a new random snapshot file, with the old residue only being processed by the request cleanup.
   - Every time a real Bash commmand is executed, check again whether the Cached snapshot file is still accessible; If the file is lost, this time back to login shell, do not skip `-l`.
   - If the user cancels the command or closes an adapter during snapshot creation, the real model command does not continue spawn.
   - The current process creates successful snapshots that `NodeExecutionAdapter.close()` try unlink; Anomalous residues will be cleaned up by reference cleanup.
   - Default delete `shell-snapshots/` Top layer mtime over 30 days `.sh` Documentation.
   - CMD And legacy shell does not create and does not create.

3. PixCode startup script snapshot
   - By `apps/pixcode-cli/packages/adapters/src/exec/bash-startup-script.ts` According to the evaluation request `bashPrelude` (a) Generate and materialize; No more core sides `bash-startup.ts` descriptor.
   - This script is... PixCode Internal implementation infrastructure, no provider-visible Prompt content, tool schema.
   - `rg` Fallback is always kept; `find` / `grep` Map to `bfs` / `ugrep` It's... Session Fixed enhanced search startup preferences for runtime materialization, enabled by default.

The order of execution is: first source shell init snapshot, then source PixCode Startup script, final execution of model command and cwd capture tracker. snapshot file path not acting session state protracted; cold resume followed by new random snapshot created by adapter based on the current shell selection space. The old file cannot be restored directly as ready snapshot.

## Sesection Structure

`ExecutionShellSelection` It is the only data structure for cross-contracts, daapters, core, Bootstream.

- `dialect`: Execute packaging syntax, currently as `posix`,`git-bash`,`cmd` or `legacy-shell`.`legacy-shell` Only POSIX Not found bash/zsh Time output (%)`/bin/sh`).
- `source`: Select Source, currently as `auto-detected`,`user-config` or `legacy-fallback`.
- `path`: Dissolved implementable path. Legacy fallback can have no path.
- `display.name`: provider-visible Stable name, for example `zsh`,`bash`,`Git Bash`,`cmd.exe`,`system shell`. It's forbidden to show absolute paths here. `dialect=cmd` It's all written. `cmd.exe`(`WINDOWS_CMD_SHELL_DISPLAY_NAME` Handpicks. CMD It's the same way Windows goes back.
- `id` / `label`: Setup item or diagnostic display metadata, omission provider-visible contract.

Runtime config `bashShellSelection` As source of truth. The code for bottom addition still uses existing `shellOverride` Fields load this action, but runtime / tooltext no longer maintains the second `bashShellOverride` Status.

## Parsing rules

macOS / Linux:

- Parse Available `zsh` / `bash`.
- If... `$SHELL` It's enforceable in itself. `zsh` or `bash`, can be used directly.
- If user uses `fish` Wait, wait. Bash-compatible Shell, no. `fish` As Bash tool shell; Continue from `PATH` And look in the fixed path. `zsh` / `bash`.
- Not found `zsh` / `bash` time, return `legacy-fallback`, preserve the old general shell fallback behavior.

Windows:

- The user selects Git Bash with preference for this selection.
- User Visibility Selection CMD , first used CMD.
- First parsing Git Bash in automatic mode.
- Git Bash found by `@pixcode/shared/node` It's... Node-only (b) The availability of detectors; Set the candidate list to CLI Reuses the same rule and does not modify setting fields, movement, cache or execution policy.
- Keep the original fixed directory first, followed by the PATH Sort all Git candidates. PATH The entry removes the initial quote and skips the empty entry; A Git does not match Bash and continues with the first Git proxy directory as the only installation directory.
- If the original rule is not found, supplement the system Program Files directory, `GIT_INSTALL_ROOT`, Git for Windows registration forms `InstallPath`(HKCU/HKLM,32/64 bit view, Scop user/global root and configuration, PATH `shims` Root Thread, and Chocolatey PortableGit Tool Root. Add installation root to match `bin\\bash.exe`,`cmd\\git.exe`,`git-bash.exe`; Read only regular candidates and do not perform program detection.
- The file and installation record is read as a different step for IO. The missing, invalid or unreadable installation trails continue to be found in other sources; The registration form only asks for specified installation keys, with limited execution time and no retrying. (a) Candidatures are eliminated and the order is maintained; Not Windows does these readings. Execute readiness to check the cancelled signal and off-mark after finding await and not to start again after stopping. shell-init snapshot support process, still returned cancelled from the already active portal.
- Scoop Root Overwrite `SCOOP`,`SCOOP_GLOBAL`,`ROOT_PATH`/`GLOBAL_PATH` Configure, Default Directory for Current Users, and PATH Medium `shims` Father's directory. Chocolatey Tool Roots Only `ChocolateyToolsLocation` or an old version of the tool root variable. Read existing installed variables, do not add PixCode path variable.
- Secure Borders (Standing)CR-01_Other Organiser `ProgramData` or `SystemDrive` Scoop / `tools\\git` Performance candidate. These two shared directories only come from the installation of root variables, user configuration, PATH (b) Participate in detection only when a clear trail of the record is installed; Empty, invalid, or read failure does not restore the default shared directory bin. The three supporting files are only layout checks, not masters. ACL or signature trust verification; `source=system` It is an existing source label and does not imply a credible procedure. Only delete no thread shared directory detection, do not add ACL Frame, manual path entry or setting field.
- Normal PortableGit PATH The installation layout of the real Git or Git Bash starter found; Nothing. PATH, configuration, variable or installation of a recorded random decompression directory does not guarantee detection. Do not scan disks, do not add manual path entrances, do not WSL/Cygwin/MSYS2 Any `bash.exe` As Git Bash. `git-bash.exe` Only for layout verification/pathline, actual return `bin\\bash.exe`.
- Return to cover installation sources, quotes and casecase environment keys, previous Git no Bash and the latter available, invalid root and log reading failed; Retain the original obvious choice, CMD Retrogression and initialization of short-circuit behaviour. App candidate lists use a repeatable runtime view of the segregated layout; CLI This will be done after the existing implementation portal has been detected.
- Back when Git Bash was not found CMD selection:`dialect=cmd`,`source=auto-detected`,`id=auto:cmd`,`path=ComSpec ?? "cmd.exe"`,`display.name=cmd.exe` And bring cmd provider. Starts in the same form as the original ComSpec returned (`shell: <path>` Give the order as it is. cmd.exe).
  - It's back here. `legacy-shell` / `system shell`: Select layer does not know the implementer, while the executive layer reads the ComSpec. It's a model. `Shell: system shell`, plus the tool name Bash, press the bash to write the command, cmd.exe Do not recognize lls, cat, head etc. (the next step of the online freeze of 36-42% appears). The Executor now only determines once at the selection level, model, permission, Guarded reading the same list.
  - Because dialect becomes `cmd` Guarded, start pressing. CMD Syntax: Match dangerous commands on these machines. `legacy-shell` All of them. `unsupported`); Read only determination, prefix rule, startup source, embedded search

## Prompt and Cache

The model only knows the current shell through an environment announcement, without a separate shell alarm. I'll see the announcement rules. `apps/pixcode-cli/docs/design/v2/loop/meta-user-context.md`; Section related to shell:

- Each request compares the current selection `display.name` With the most recent environmental bulletin in history, Shell.
- The first announcement is complete. `# Environment`, Shell is currently self-contained.
- Then shell does not read new settings at the same time (usually cold resize), add `# Environment update` It's... ` - Shell: <new> (was <old>)` One line; Shell's last bulletin is empty (old Windows sessions) `(was …)`.
- Shell, yes. `cmd.exe` I don't think so. CMD The rule is always placed in Shell parenthesis: Full block writing `Shell: cmd.exe (<rule>)`, update instead `cmd.exe` Time Write `Shell: cmd.exe (was <old>; <rule>)`. Other Switches (includes departure) `cmd.exe`) Write only `(was <old>)`; Leave. `cmd.exe` If you re-dispatch the whole piece, Shell will take it with you. `(was cmd.exe)`. For the text and reasons, see `apps/pixcode-cli/docs/design/v2/loop/meta-user-context.md`.
- The bulletin library, where the request is made, is returned from the original location of the hydration and therefore only compares with the latest bulletin: the settings are unchanged and are not repeated; A B A every change will be announced. The historical prefix that has been sent remains unchanged between the number of times cold resume.
- System does not contain shell, toggle shell without rewriting sent prefix.
- Environmental bulletins are input attachments and follow the same skip rule: first round of notification after cold recovery (in the case of a new round)`task_notification` / `subagent_reply`) The first request does not collect input attachments, and the shell changes are announced only after the tool results. The model in this request may still use the old shell to write the command, and the Bashir has been executed with the new shell. The same is true for environmental fields such as cwd, which do not make a separate exception for shell.

`apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts` Runs the boundary and resume entry Lazy requests a host candidate and repeats the result during the app life cycle. Host candidature invalid or unspecified, then by CLI Operating environment `resolveEffectiveBashShellSelection()` Auto parsing. Could not close temporary folder:%s

Preheat is not frozen; Read it before the first real user executes it. desktop continuous, web-remote replayable, legacy/V4 It's all about the same thing, the same thing, the same thing, the same thing. app/runtime admission.desktop-attached Remote, pass. workspace-scoped Agent Service requests to return locally to desk shared host `SettingService`; Cell phone. `/remote` Restart that Host. relay/main Do not save shell settings, remote `~/.pixcode/v2` I'm not doing anything. desktop-attached Workspace's authoritative source.

Old Host returns `-32601` or Agent Host returns not yet connected `-32020` time, hold CLI Autolysis; Could not close temporary folder:%s The rule follows: in both cases, the user selects the shell (e. g. CMD) will not take effect and will be replaced by automatic resolution, and changes will be similarly communicated to the model through environmental bulletins. There's no new here. per-send Pull, set up radio, cache sync or Session Level setting snapshot.

## Explore Succession

Explore 's son-inheriting father's valid shell action:

- Child Prompt. `EnvInfo.shell` Use parent self-use `display.name`.
- The rash tool execution of child runtime is also used for the same kind of action.

So the Shell in the Explore model matches the real Bash execution path.

## Non-target

- No, I'm not. provider-visible The absolute shell path is exposed in text.
- No, I don't. app-global Shell Settings Copy As remote-scoped setting; The distance is read only once on demand through the parent Shared Host.
- (a) Do not make rash tool directly spawn error; Parsing failed to continue the original generic shell fallback.
