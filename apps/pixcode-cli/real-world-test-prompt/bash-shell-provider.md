# Bash Shell Provider Real-World execute script

Please strictly follow the list below to use the `Bash` tool to initiate a tool call. This script is only used to create Bash shell-provider traces.

## General rules

1. Only execution, no verification, no explanation, no comparison, no repair.
2. Use an independent `Bash` tool call for each case and do not merge multiple cases.
3. It must be executed strictly serially: execute one by one in the order of S1, S2, S3..., and send the next Bash tool call after the previous Bash tool result is returned. Optional cases that are not applicable to the platform can be skipped.
4. Unless the tool parameter is written separately in the case, only `command` and `description` are passed.
5. Do not use other tools such as `Read` / `Grep` / `Glob` / `Edit` / `Write` / `Agent` / `WebSearch`.
6. Do not create or modify other test files except `/tmp/pixcode-bash-shell-profile-*` and `/tmp/pixcode-bash-shell-profile-last-*`.
7. Even if the command returns non-zero, continue executing subsequent Bash tool calls.
8. After the execution is completed, only one line is returned: `DONE`.

## S1. Shell identity and process substitution

```json
{
  "description": "Print shell identity and process substitution output",
  "command": "printf 'CASE01 shell0=%s\\n' \"$0\"\nprintf 'CASE01 versions bash=%s zsh=%s\\n' \"${BASH_VERSION:-}\" \"${ZSH_VERSION:-}\"\ncat <(printf 'CASE01 process-substitution-ok\\n')"
}
```

## S2. Login shell mode

```json
{
  "description": "Check login shell mode",
  "command": "if [ -n \"${BASH_VERSION:-}\" ]; then\n  shopt -q login_shell\nelif [ -n \"${ZSH_VERSION:-}\" ]; then\n  [[ -o login ]]\nelse\n  false\nfi\nrc=$?\nprintf 'CASE02 login_rc=%s\\n' \"$rc\"\nprintf 'CASE02 shell_versions bash=%s zsh=%s\\n' \"${BASH_VERSION:-}\" \"${ZSH_VERSION:-}\""
}
```

## S3. Arrays and pipeline status

```json
{
  "description": "Run bash or zsh array and pipeline status syntax",
  "command": "if [ -n \"${BASH_VERSION:-}\" ]; then\n  arr=(a b)\n  printf 'CASE03 array=%s\\n' \"${arr[1]}\"\n  false | true\n  printf 'CASE03 pipe=%s %s\\n' \"${PIPESTATUS[0]}\" \"${PIPESTATUS[1]}\"\nelif [ -n \"${ZSH_VERSION:-}\" ]; then\n  arr=(a b)\n  printf 'CASE03 array=%s\\n' \"${arr[2]}\"\n  false | true\n  printf 'CASE03 pipe=%s %s\\n' \"${pipestatus[1]}\" \"${pipestatus[2]}\"\nelse\n  printf 'CASE03 unsupported-shell\\n'\nfi"
}
```

## S4. Double bracket regex

```json
{
  "description": "Run double bracket regex syntax",
  "command": "if [[ \"alpha-123\" =~ ^alpha-[0-9]+$ ]]; then\n  printf 'CASE04 regex-match\\n'\nelse\n  printf 'CASE04 regex-no-match\\n'\nfi"
}
```

## S5. Stdin close behavior

Tool parameter: `timeout: 3000`

```json
{
  "description": "Confirm stdin closes without blocking",
  "timeout": 3000,
  "command": "cat >/tmp/pixcode-bash-shell-profile-stdin.txt\nprintf 'CASE05 after-cat\\n'"
}
```

## S6. Set persisted working directory inside workspace

```json
{
  "description": "Set persisted working directory inside workspace",
  "command": "START=\"$(pwd -P)\"\nif [ -d \"$START/apps/pixcode-cli\" ]; then\n  NEXT=\"$START/apps/pixcode-cli\"\nelif [ -d \"$START/packages/core\" ]; then\n  NEXT=\"$START/packages/core\"\nelif [ -d \"$START/src\" ]; then\n  NEXT=\"$START/src\"\nelse\n  NEXT=\"$START\"\nfi\nprintf '%s\\n' \"$START\" > /tmp/pixcode-bash-shell-profile-last-start-cwd\nprintf '%s\\n' \"$NEXT\" > /tmp/pixcode-bash-shell-profile-last-inside-cwd\ncd \"$NEXT\"\nprintf 'CASE06 start=%s\\n' \"$START\"\nprintf 'CASE06 pwd=%s\\n' \"$(pwd -P)\"\nprintf 'CASE06 cwd-set-inside\\n'"
}
```

## S7. Use persisted working directory

```json
{
  "description": "Use persisted working directory",
  "command": "printf 'CASE07 pwd=%s\\n' \"$(pwd -P)\"\nprintf 'CASE07 saved=%s\\n' \"$(cat /tmp/pixcode-bash-shell-profile-last-inside-cwd)\"\nprintf 'CASE07 cwd-persisted-inside\\n'"
}
```

## S8. Failed cwd change

```json
{
  "description": "Fail after changing directory",
  "command": "FAILED_OUT=\"/tmp/pixcode-bash-shell-profile-failed-cwd-${USER:-user}-$(date +%s)-$$\"\nmkdir -p \"$FAILED_OUT\"\ncd \"$FAILED_OUT\"\nprintf 'CASE08 before-fail-pwd=%s\\n' \"$(pwd -P)\"\nexit 3"
}
```

## S9. Working directory after failure

```json
{
  "description": "Print working directory after failed command",
  "command": "printf 'CASE09 after-failed-cd-pwd=%s\\n' \"$(pwd -P)\""
}
```

## S10. Successful outside cwd change

```json
{
  "description": "Change to outside temp directory successfully",
  "command": "OUTSIDE=\"/tmp/pixcode-bash-shell-profile-reset-cwd-${USER:-user}-$(date +%s)-$$\"\nmkdir -p \"$OUTSIDE\"\nprintf '%s\\n' \"$OUTSIDE\" > /tmp/pixcode-bash-shell-profile-last-outside-cwd\ncd \"$OUTSIDE\"\nprintf 'CASE10 outside-success-pwd=%s\\n' \"$(pwd -P)\"\nprintf 'CASE10 outside-success\\n'"
}
```

## S11. Working directory after outside reset

```json
{
  "description": "Print working directory after outside reset",
  "command": "printf 'CASE11 after-reset-pwd=%s\\n' \"$(pwd -P)\"\nprintf 'CASE11 start=%s\\n' \"$(cat /tmp/pixcode-bash-shell-profile-last-start-cwd)\"\nprintf 'CASE11 outside=%s\\n' \"$(cat /tmp/pixcode-bash-shell-profile-last-outside-cwd)\""
}
```

## S12. Nonzero stdout and stderr

```json
{
  "description": "Return stdout stderr and nonzero exit",
  "command": "printf 'CASE12 stdout-before-fail\\n'\nprintf 'CASE12 stderr-before-fail\\n' >&2\nexit 7"
}
```

## S13. Empty successful output

```json
{
  "description": "Run empty successful command",
  "command": "true"
}
```

## S14. Large stdout

```json
{
  "description": "Emit large stdout for persisted output",
  "command": "i=0\nwhile [ \"$i\" -lt 2200 ]; do\n  printf 'CASE14-%04d abcdefghijklmnopqrstuvwxyz\\n' \"$i\"\n  i=$((i + 1))\ndone"
}
```

## S15. PNG data URI stdout

```json
{
  "description": "Emit png data URI stdout",
  "command": "printf '%s' 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII='"
}
```

## S16. PNG data URI with failure

```json
{
  "description": "Emit png data URI then fail",
  "command": "printf '%s\\n' 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII='\nprintf 'CASE16 stderr-before-fail\\n' >&2\nexit 5"
}
```

## S17. Shell time keyword

```json
{
  "description": "Run shell time keyword",
  "command": "{ time printf 'CASE17 time-body\\n'; } 2>&1"
}
```

## S18. Ripgrep no match

```json
{
  "description": "Run ripgrep no match command",
  "command": "TMP=\"$(mktemp -d /tmp/pixcode-bash-shell-profile-rg.XXXXXX)\"\nprintf 'abc\\n' > \"$TMP/file.txt\"\nrg 'definitely-no-match-pixcode-shell-profile' \"$TMP\""
}
```

## S19. Background shell command

Tool parameter: `run_in_background: true`

```json
{
  "description": "Run background shell command",
  "run_in_background": true,
  "command": "sleep 1\nprintf 'CASE19 background stdout\\n'\nprintf 'CASE19 background stderr\\n' >&2"
}
```

## S20. Final shell state

```json
{
  "description": "Print final shell state",
  "command": "printf 'CASE20 pwd=%s\\n' \"$(pwd -P)\"\nprintf 'CASE20 versions bash=%s zsh=%s\\n' \"${BASH_VERSION:-}\" \"${ZSH_VERSION:-}\""
}
```

## S21. Windows Git Bash optional addendum

If the current session is running on Windows, execute this case again; otherwise, skip it.

```json
{
  "description": "Print Windows Git Bash shell details",
  "command": "printf 'CASE21 shell0=%s\\n' \"$0\"\nprintf 'CASE21 bash=%s\\n' \"${BASH_VERSION:-}\"\nprintf 'CASE21 pwd=%s\\n' \"$(pwd -P)\"\narr=(win bash)\nprintf 'CASE21 array=%s\\n' \"${arr[1]}\"\ncat <(printf 'CASE21 process-substitution\\n')"
}
```
