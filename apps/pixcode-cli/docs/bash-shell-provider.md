# Bash Shell Provider current implementation

Update date: 2026-11-17

This article was originally an implementation plan for the Bash execution form. Implementation is complete and continues to be extended to Windows, runtime shell selection,
startup source and embedded search prelude; the current facts are recorded below and are no longer plans to be executed.

## Current contract

Bash tool creates:

```ts
command: {
  mode: "shell",
  command: input.command,
  shellProfile: "posix-bash",
}
```

`shellProfile` is the execution port's internal profile: only Bash tool settings, generic shell, hooks and configuration runner
Not allowed to be inherited. The adapter parses the real shell for this profile and tries to use `shell: false` to directly spawn; POSIX cannot find bash/zsh
Explicitly return to the `legacy-shell` selection and downgrade to the legacy system shell (`/bin/sh`). Windows no longer spawns `legacy-shell`.

## Shell selection

```text
user-config selection (new session and cold resume both read the current settings)
  -> platform auto-detect
  -> POSIX: legacy system shell fallback; Windows: CMD on ComSpec
```

POSIX:

- `$SHELL` is preferred if it is bash/zsh and executable;
- Otherwise in PATH and `/bin`, `/usr/bin`, `/usr/local/bin`, `/opt/homebrew/bin` according to user shell preference
  Find bash/zsh;
- provider sets `SHELL=<resolved path>`, `GIT_EDITOR=true`, and executes the binary directly.

Windows:

- User explicitly selects available Git Bash or CMD;
- Find the default Program Files Git Bash when not explicitly selected, and then reverse from the `git.exe` location;
- Git Bash uses `dialect=git-bash`, `shell=false`; CMD uses `dialect=cmd` and cmd shell;
- Manually selected CMD and the following fallback, the display name is `cmd.exe`;
- Return auto-detected selection of `dialect=cmd`, `path=ComSpec ?? "cmd.exe"` when no selection is available. Execution form and original
  ComSpec falls back the same; see `docs/runtime-tools/bash-effective-shell-snapshot.md` for the reason.

The provider only injects the common variables listed above and variables named by PixCode itself, and does not introduce environment variables named by other products.

## Runtime selection

shell is a setting that is read when the runtime is initialized, rather than a global setting that is re-read with each Bash call:

- Initialize `bashShellSelection` before first real user execution; deferred draft can refresh Environment context before first release;
- cold resume also reads the current settings and does not restore the shell when the session was created; selection does not fall into the library;
- There is no hot update during runtime survival; shell setting changes take effect immediately for new sessions, and take effect for existing sessions at the next cold resume;
- The shell changes are informed to the model by the environment announcement: ` - Shell: <new> (was <old>)`, the library is written according to the request, and the cold recovery is restored in place.
  No repeated additions.

The workspace path/identity does not participate in the shell identity; the actual executable availability is determined by the Agent running environment. remote session
Therefore use the remote machine's shell, rather than the desktop's native `$SHELL`.

## Startup source and embedded search

`bash-startup-script.ts` only takes effect for `posix-bash` profile:

- Materialize 0600 source script in session `bash-startup/` directory of PixCode storage;
- Convert Git Bash paths to their readable format;
- Optional leading sources and embedded search prelude in order `. <quoted path>`;
- CMD/legacy dialect does not inject POSIX source;
- The script file name contains the content hash, and the same content is reused.

This link is used to put bundled bfs/ugrep and other search preludes into the actual Bash environment without changing the model-visible command.
Nor does generic execution become Bash.

## cwd persistence

Foreground Bash's `captureCwdAfterSuccess` continues to be implemented by the execution adapter's cwd capture plan:

```text
prepare command
  -> apply startup sources
  -> wrap cwd capture
  -> resolve shell provider
  -> spawn
  -> Read resolvedCwd at exit 0
  -> runtime.setWorkingDirectory
```

Background Bash clears cwd capture when starting and does not update session cwd. The shell provider cannot create a second cwd file or
Move cwd persistence to core handler.

## Current code and tests

- `packages/contracts/src/interfaces/execution.port.ts`
- `packages/core/src/tool/handlers/bash.ts`
- `packages/core/src/runtime/methods/session-shell-environment.ts`
- `packages/adapters/src/exec/bash-shell-provider.ts`
- `packages/adapters/src/exec/bash-startup-script.ts`
- `packages/adapters/src/exec/cwd-capture.ts`
- `packages/adapters/tests/exec.test.ts`
- `packages/adapters/tests/bash-startup-script.test.ts`
- `packages/core/tests/bash-handler.test.ts`

Tests cover POSIX bash/zsh syntax, Windows Git Bash/CMD, fixed directories and PATH fallback, legacy fallback, env
overlay, cwd capture, background behavior, startup source, cold resume reads the current shell and announces changes, and generic
The shell does not read the Bash profile.

## Boundary

- The shell provider does not promise all interactive behaviors of the user rc/profile; startup parameters and source strategies are subject to adapter testing.
- The provider-visible behavior contract of Bash tool is subject to `apps/pixcode-cli/docs/design/v2/tool/04-bash.md`; this document only describes
  selection/execution architecture.
