# WSL UNC Workspace Open Prompt

## Background

Windows users can directly open WSL UNC paths such as `\\wsl.localhost\Ubuntu\home\...` or `\\wsl$\Ubuntu\home\...` from the system directory picker. Such paths can be accessed by Windows file APIs, but if opened as a local workspace, Agent / Bash / terminal will run in the Windows host environment rather than the WSL Linux environment.

This leads to the following problems:

- Commands need to repeatedly enter WSL indirectly through PowerShell / Git Bash / `wsl.exe`, easily causing quoting and path escaping problems.
- Tools such as `git`, `node`, `npm`, and `live-server` resolve the Windows PATH, not the Linux PATH inside WSL.
- PowerShell environment variable syntax differs from Bash, and users easily misuse `$FOO` / `FOO=bar command` in the Windows shell.

## Design

When a local path selected by the user matches a WSL UNC prefix, PixCode does not automatically switch to a remote WSL workspace. Automatic switching would change the command execution environment, configuration isolation key, and remote session lifecycle, which is a choice that requires user confirmation.

The correct behavior is to prompt the user:

1. Recommend opening the workspace through "Remote Connection -> WSL", so commands execute in the WSL Linux environment.
2. After the user confirms, only open the remote connection dialog with WSL preselected; do not automatically connect and do not automatically convert the path.
3. When the user cancels or closes the prompt, continue opening the original UNC path as a local workspace.

## Impact

- Only affects the desktop local workspace opening entry point.
- Does not change existing WSL remote workspace, SSH, Docker, or Web remote control flows.
- Does not change the openability of `\\wsl.localhost` paths; users can still choose to continue opening by path.

## Verification Points

- `\\wsl.localhost\Ubuntu\home\user\repo` and `\\wsl$\Ubuntu\home\user\repo` trigger the prompt.
- Ordinary Windows paths and ordinary UNC network share paths do not trigger the prompt.
- After selecting the recommended action, the remote connection dialog opens with WSL preselected.
- After selecting to continue with the path, the original local workspace opening flow is still called.
