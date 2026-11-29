# CMD read-only judgment

The `Bash` tool cannot use Bash AST to determine read-only when the session shell is `cmd` or `legacy-shell` (`type # & python x.py`
In Bash only `type` remains). This module makes conservative judgments based on CMD syntax and is only called by `resolveBashPermissionCapability` of `bash.ts`.

- Only applies if the actual executor is cmd.exe: `cmd` on Windows and path matches Node's cmd regular, or `legacy-shell` on Windows
  (Falls back to `ComSpec ?? cmd.exe`). The shell must also be a full path with a drive letter, and the realpath is equal to `%SystemRoot%` under System32 /
  SysWOW64's cmd.exe; the naked name `cmd.exe` is not recognized. POSIX's `legacy-shell` is `/bin/sh`, which always returns false.
- Only accepts a single simple command composed of whitelist characters; the command is limited to `dir`, `type`, `findstr`, `where`, and git read-only subcommands.
- External programs require that neither the working directory nor the directory in the PATH located in the workspace has a program with the same name, and the PATH entries are full paths with drive letters (`C:\…`, UNC is not accepted); UNC / `\??\` paths and device names are rejected.
- If it cannot be determined, it will always return false, prefix/wildcard allow will not be relaxed, and deny/ask matching and guarded dangerous command determination will not be affected.
- Use `setCmdReadonlyHostForTest` when testing needs to simulate Windows, and pass `undefined` to restore when finished.

For rules and whitelists, see `apps/pixcode-cli/docs/design/v2/tool/04-bash.md` "read-only Bash allowlist";
The runtime regression is located in `tests/bash-cmd-readonly-policy.test.ts`.
