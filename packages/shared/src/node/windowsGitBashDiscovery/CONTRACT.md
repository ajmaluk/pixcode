# Windows Git Bash Discovery

This module is only responsible for reading limited installation clues on the execution machine and returning the first usable Git Bash path. Settings and CLI consume the same algorithm; the module does not persist settings or session state.

- Existing precedence between fixed directories and PATH is preserved; new sources are only read when they miss.
- When a Git in PATH has no paired Bash, continue to subsequent candidates; Scoop shims only provide root directory clues and do not execute proxies.
- New roots are validated against the Git for Windows layout, returning `bin\bash.exe` without executing window launchers or other distro Bash binaries.
- Layout validation is not trust validation. Global Scoop and system-drive `tools\git` are not default candidates without clues; they are only checked when explicitly pointed to by install env vars, user config, PATH, or install records, and this fallback is not restored if clues are missing or invalid. The current user's default Scoop directory is kept.
- Files, configs, and registry are read asynchronously; only deterministic install keys and known relative paths are queried, with no directory recursion, process execution probing, or persistent caching.
- Failures reading install clues can recover via the next source; returns `undefined` when no valid candidate exists without deciding CMD or user-selection semantics on behalf of callers.
- Tests inject file checks and install record readers so host installations do not affect results. Non-Windows platforms return `undefined` without performing this IO.

See [Shell spec](../../../../../docs/runtime-tools/bash-effective-shell-snapshot.md) for the full discovery order and override boundaries.
